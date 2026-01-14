'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/components/ui/use-toast';
import { getFeeds, syncFeeds, updateFeedSettings, type Feed } from '@/lib/api';
import { ArrowLeft, RefreshCw, Loader2 } from 'lucide-react';

export default function FeedsPage() {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [feeds, setFeeds] = useState<Feed[]>([]);
  const [updatingFeed, setUpdatingFeed] = useState<string | null>(null);

  const loadFeeds = async () => {
    try {
      const data = await getFeeds();
      setFeeds(data.feeds);
    } catch (error) {
      toast({
        title: 'エラー',
        description: 'フィードの取得に失敗しました。',
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadFeeds();
  }, []);

  const handleSync = async () => {
    setSyncing(true);
    try {
      const result = await syncFeeds();
      toast({
        title: '同期完了',
        description: `追加: ${result.added}, 更新: ${result.updated}, 削除: ${result.removed}`,
      });
      await loadFeeds();
    } catch (error) {
      toast({
        title: 'エラー',
        description: error instanceof Error ? error.message : '同期に失敗しました。',
        variant: 'destructive',
      });
    } finally {
      setSyncing(false);
    }
  };

  const handleUpdateFeed = async (
    feedId: string,
    settings: {
      priority?: 'high' | 'normal' | 'low';
      always_deliver?: boolean;
      enabled?: boolean;
    }
  ) => {
    setUpdatingFeed(feedId);
    try {
      await updateFeedSettings(feedId, settings);
      setFeeds((prev) =>
        prev.map((f) =>
          f.id === feedId
            ? {
                ...f,
                priority: settings.priority ?? f.priority,
                always_deliver: settings.always_deliver !== undefined ? (settings.always_deliver ? 1 : 0) : f.always_deliver,
                enabled: settings.enabled !== undefined ? (settings.enabled ? 1 : 0) : f.enabled,
              }
            : f
        )
      );
    } catch (error) {
      toast({
        title: 'エラー',
        description: '設定の更新に失敗しました。',
        variant: 'destructive',
      });
    } finally {
      setUpdatingFeed(null);
    }
  };

  // Group feeds by category
  const feedsByCategory = feeds.reduce(
    (acc, feed) => {
      const category = feed.category || '未分類';
      if (!acc[category]) {
        acc[category] = [];
      }
      acc[category].push(feed);
      return acc;
    },
    {} as Record<string, Feed[]>
  );

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <Loader2 className="h-8 w-8 animate-spin" />
      </div>
    );
  }

  return (
    <div className="container mx-auto py-8 px-4">
      <div className="flex items-center gap-4 mb-8">
        <Link href="/">
          <Button variant="ghost" size="icon">
            <ArrowLeft className="h-4 w-4" />
          </Button>
        </Link>
        <div className="flex-1">
          <h1 className="text-3xl font-bold">フィード管理</h1>
          <p className="text-muted-foreground mt-1">フィードの優先度や配信設定を管理します</p>
        </div>
        <Button onClick={handleSync} disabled={syncing}>
          {syncing ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              同期中...
            </>
          ) : (
            <>
              <RefreshCw className="mr-2 h-4 w-4" />
              Feedlyと同期
            </>
          )}
        </Button>
      </div>

      {Object.keys(feedsByCategory).length === 0 ? (
        <Card>
          <CardContent className="py-8 text-center text-muted-foreground">
            フィードがありません。Feedlyと同期してください。
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-6">
          {Object.entries(feedsByCategory).map(([category, categoryFeeds]) => (
            <Card key={category}>
              <CardHeader>
                <CardTitle>{category}</CardTitle>
                <CardDescription>{categoryFeeds.length} フィード</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  {categoryFeeds.map((feed) => (
                    <div
                      key={feed.id}
                      className="flex items-center gap-4 p-4 border rounded-lg"
                    >
                      <div className="flex-1 min-w-0">
                        <p className="font-medium truncate">{feed.title}</p>
                        {feed.url && (
                          <p className="text-sm text-muted-foreground truncate">{feed.url}</p>
                        )}
                      </div>

                      <div className="flex items-center gap-4">
                        <div className="flex items-center gap-2">
                          <span className="text-sm text-muted-foreground">優先度:</span>
                          <Select
                            value={feed.priority || 'normal'}
                            onValueChange={(value) =>
                              handleUpdateFeed(feed.id, {
                                priority: value as 'high' | 'normal' | 'low',
                              })
                            }
                            disabled={updatingFeed === feed.id}
                          >
                            <SelectTrigger className="w-24">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="high">高</SelectItem>
                              <SelectItem value="normal">普通</SelectItem>
                              <SelectItem value="low">低</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>

                        <div className="flex items-center gap-2">
                          <span className="text-sm text-muted-foreground">必ず配信:</span>
                          <Switch
                            checked={feed.always_deliver === 1}
                            onCheckedChange={(checked) =>
                              handleUpdateFeed(feed.id, { always_deliver: checked })
                            }
                            disabled={updatingFeed === feed.id}
                          />
                        </div>

                        <div className="flex items-center gap-2">
                          <span className="text-sm text-muted-foreground">有効:</span>
                          <Switch
                            checked={feed.enabled !== 0}
                            onCheckedChange={(checked) =>
                              handleUpdateFeed(feed.id, { enabled: checked })
                            }
                            disabled={updatingFeed === feed.id}
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
