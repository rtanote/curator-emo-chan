import OpenAI from 'openai';
import type { FeedlyEntry, ScoredEntry, Feed, FeedSettings, CategorySettings } from '../types';

export class CurationEngine {
  private openai: OpenAI;

  constructor(apiKey: string) {
    this.openai = new OpenAI({ apiKey });
  }

  async scoreArticles(
    entries: FeedlyEntry[],
    feeds: (Feed & Partial<FeedSettings>)[],
    alwaysDeliverFeedIds: Set<string>
  ): Promise<ScoredEntry[]> {
    if (entries.length === 0) return [];

    // Create feed lookup map
    type FeedWithSettings = Feed & Partial<FeedSettings>;
    const feedMap = new Map<string, FeedWithSettings>(feeds.map((f) => [f.id, f]));

    // Process in batches to avoid token limits
    const BATCH_SIZE = 15;
    const scoreMap = new Map<string, { score: number; reason: string }>();

    // Get always deliver feed titles for context
    const alwaysDeliverTitles = feeds
      .filter((f) => alwaysDeliverFeedIds.has(f.id))
      .map((f) => f.title);

    const categories = [...new Set(feeds.map((f) => f.category).filter(Boolean))];

    for (let i = 0; i < entries.length; i += BATCH_SIZE) {
      const batch = entries.slice(i, i + BATCH_SIZE);

      const articlesToScore = batch.map((entry) => ({
        id: entry.id,
        title: entry.title,
        summary: entry.summary?.content?.slice(0, 200) ?? entry.content?.content?.slice(0, 200) ?? '',
      }));

      const prompt = `You are a news curator. Score the following articles by relevance on a scale of 1-10.

User Profile:
- Priority feeds: ${alwaysDeliverTitles.join(', ') || 'None'}
- Interest categories: ${categories.join(', ')}

Articles:
${articlesToScore.map((a, idx) => `${idx + 1}. "${a.title}"\n   ${a.summary.slice(0, 100)}`).join('\n')}

Output as JSON array with ${articlesToScore.length} items:
[{"id": "article_id", "score": 8, "reason": "brief reason"}]

Only output the JSON array, nothing else.`;

      try {
        const response = await this.openai.chat.completions.create({
          model: 'gpt-4o-mini',
          messages: [{ role: 'user', content: prompt }],
          temperature: 0.3,
          max_tokens: 1500,
        });

        const content = response.choices[0]?.message?.content ?? '[]';

        // Try to extract JSON from response
        let jsonContent = content.trim();
        const jsonMatch = jsonContent.match(/\[[\s\S]*\]/);
        if (jsonMatch) {
          jsonContent = jsonMatch[0];
        }

        // Try to parse JSON, with recovery for truncated responses
        let scores: { id: string; score: number; reason: string }[] = [];
        try {
          scores = JSON.parse(jsonContent);
        } catch (parseError) {
          // Try to recover from truncated JSON by finding complete objects
          console.warn('JSON parse failed, attempting recovery:', parseError);
          const objectMatches = jsonContent.matchAll(
            /\{\s*"id"\s*:\s*"[^"]*"\s*,\s*"score"\s*:\s*(\d+)\s*,\s*"reason"\s*:\s*"[^"]*"\s*\}/g
          );
          for (const match of objectMatches) {
            try {
              const obj = JSON.parse(match[0]);
              scores.push(obj);
            } catch {
              // Skip malformed objects
            }
          }
          console.log(`Recovered ${scores.length} scores from truncated response`);
        }

        // Map scores by index since IDs may not match exactly
        scores.forEach((s, idx) => {
          if (idx < batch.length) {
            scoreMap.set(batch[idx].id, { score: s.score, reason: s.reason });
          }
        });
      } catch (error) {
        console.error('Batch scoring error:', error);
        // Use default scores for this batch
        batch.forEach((entry) => {
          scoreMap.set(entry.id, { score: 5, reason: 'Default score' });
        });
      }
    }

    return entries.map((entry) => {
      const feedId = entry.origin?.streamId ?? '';
      const feed = feedMap.get(feedId);
      const scoring = scoreMap.get(entry.id);

      let score = scoring?.score ?? 5;

      // Boost score for always deliver feeds
      if (alwaysDeliverFeedIds.has(feedId)) {
        score = Math.min(10, score + 3);
      }

      // Boost score for high priority feeds
      if (feed?.priority === 'high') {
        score = Math.min(10, score + 1);
      } else if (feed?.priority === 'low') {
        score = Math.max(1, score - 1);
      }

      return {
        ...entry,
        score,
        reason: scoring?.reason ?? 'No reason provided',
        feedId,
        category: feed?.category ?? 'Uncategorized',
      };
    });
  }

  selectTopArticles(
    scoredEntries: ScoredEntry[],
    categorySettings: Map<string, CategorySettings>
  ): Map<string, ScoredEntry[]> {
    const result = new Map<string, ScoredEntry[]>();

    // Group by category
    const byCategory = new Map<string, ScoredEntry[]>();
    for (const entry of scoredEntries) {
      const category = entry.category;
      if (!byCategory.has(category)) {
        byCategory.set(category, []);
      }
      byCategory.get(category)!.push(entry);
    }

    // Select top articles per category
    for (const [category, entries] of byCategory) {
      const settings = categorySettings.get(category);
      // Skip if explicitly disabled OR if no settings exist (default to disabled)
      if (!settings || settings.enabled === 0) continue;

      const maxArticles = settings?.max_articles ?? 3;

      // Sort by score descending
      entries.sort((a, b) => b.score - a.score);

      // Take top N
      result.set(category, entries.slice(0, maxArticles));
    }

    return result;
  }

  async generateSummary(category: string, articles: ScoredEntry[]): Promise<string> {
    if (articles.length === 0) return '';

    // Build article info with content and source name
    const articleInfos = articles.map((a, i) => {
      const content = a.summary?.content ?? a.content?.content ?? '';
      const cleanContent = content.replace(/<[^>]*>/g, '').slice(0, 300);
      const sourceName = a.origin?.title ?? '不明なソース';
      return `${i + 1}. ソース: "${sourceName}"
   タイトル: "${a.title}"
   内容: ${cleanContent}`;
    });

    const prompt = `あなたはBOCCO emoの音声メッセージのライターです。
以下のニュース記事を要約して、音声で聞きやすい形式にしてください。

制約:
- 最大250文字以内
- 自然な日本語の話し言葉
- 各記事の内容のポイントを簡潔にまとめる
- 必ずソース名（ブログ名やサイト名）を含める（例: 「シュミットブログ」から「〇〇」について。「最果タヒ.blog」から「〇〇」の話題です。）
- URLは含めない

カテゴリ: ${category}
記事一覧:
${articleInfos.join('\n\n')}

要約文のみを出力してください。`;

    try {
      const response = await this.openai.chat.completions.create({
        model: 'gpt-4o-mini',
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.7,
        max_tokens: 300,
      });

      let summary = response.choices[0]?.message?.content ?? '';

      // Ensure character limit
      if (summary.length > 250) {
        summary = summary.slice(0, 247) + '...';
      }

      return summary;
    } catch (error) {
      console.error('Summary generation error:', error);
      // Fallback summary
      return `${category}のニュースを${articles.length}件お届けします。`;
    }
  }
}
