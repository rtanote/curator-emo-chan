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

    // Prepare articles for scoring
    const articlesToScore = entries.map((entry) => ({
      id: entry.id,
      title: entry.title,
      summary: entry.summary?.content?.slice(0, 500) ?? entry.content?.content?.slice(0, 500) ?? '',
      feedId: entry.origin?.streamId ?? '',
    }));

    // Get always deliver feed titles for context
    const alwaysDeliverTitles = feeds
      .filter((f) => alwaysDeliverFeedIds.has(f.id))
      .map((f) => f.title);

    const categories = [...new Set(feeds.map((f) => f.category).filter(Boolean))];

    const prompt = `You are a news curator. Score the following articles by relevance on a scale of 1-10.

User Profile:
- Priority feeds: ${alwaysDeliverTitles.join(', ') || 'None'}
- Interest categories: ${categories.join(', ')}

Articles:
${articlesToScore
  .map(
    (a, i) => `${i + 1}. [${a.id}] "${a.title}"
   Summary: ${a.summary.slice(0, 200)}...`
  )
  .join('\n\n')}

Output as JSON array:
[{"id": "article_id", "score": 8, "reason": "brief reason"}]

Only output the JSON array, nothing else.`;

    try {
      const response = await this.openai.chat.completions.create({
        model: 'gpt-4o-mini',
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.3,
        max_tokens: 2000,
      });

      const content = response.choices[0]?.message?.content ?? '[]';
      const scores: { id: string; score: number; reason: string }[] = JSON.parse(content);

      const scoreMap = new Map(scores.map((s) => [s.id, s]));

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
    } catch (error) {
      console.error('Scoring error:', error);
      // Return with default scores on error
      return entries.map((entry) => {
        const feedId = entry.origin?.streamId ?? '';
        const feed = feedMap.get(feedId);
        return {
          ...entry,
          score: alwaysDeliverFeedIds.has(feedId) ? 8 : 5,
          reason: 'Default score',
          feedId,
          category: feed?.category ?? 'Uncategorized',
        };
      });
    }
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
      if (settings?.enabled === 0) continue;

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

    const prompt = `You are a scriptwriter for BOCCO emo voice messages.
Summarize the following articles in a voice-friendly format.

Constraints:
- Maximum 250 characters
- Conversational, natural speech style in Japanese
- Key points only
- Number items based on article count (e.g., "1つ目は...", "2つ目は...")

Category: ${category}
Articles:
${articles.map((a, i) => `${i + 1}. "${a.title}"`).join('\n')}

Output only the summary text, nothing else.`;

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
