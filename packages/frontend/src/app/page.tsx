'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { getUserSettings, getFeeds, getCategories, getDeliveryHistory, triggerDelivery } from '@/lib/api';
import { useToast } from '@/components/ui/use-toast';
import {
  Rss,
  FolderOpen,
  History,
  Settings,
  Play,
  CheckCircle,
  XCircle,
  Loader2,
} from 'lucide-react';

export default function Dashboard() {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [triggering, setTriggering] = useState(false);
  const [stats, setStats] = useState({
    feedlyConnected: false,
    boccoConfigured: false,
    feedCount: 0,
    categoryCount: 0,
    recentDeliveries: 0,
  });

  useEffect(() => {
    async function loadStats() {
      try {
        const [settings, feedsData, categoriesData, historyData] = await Promise.all([
          getUserSettings().catch(() => null),
          getFeeds().catch(() => ({ feeds: [] })),
          getCategories().catch(() => ({ categories: [] })),
          getDeliveryHistory(5).catch(() => ({ logs: [] })),
        ]);

        setStats({
          feedlyConnected: settings?.feedlyConnected ?? false,
          boccoConfigured: settings?.boccoConfigured ?? false,
          feedCount: feedsData.feeds.length,
          categoryCount: categoriesData.categories.length,
          recentDeliveries: historyData.logs.length,
        });
      } catch (error) {
        console.error('Failed to load stats:', error);
      } finally {
        setLoading(false);
      }
    }

    loadStats();
  }, []);

  const handleTriggerDelivery = async () => {
    setTriggering(true);
    try {
      await triggerDelivery();
      toast({
        title: '配信完了',
        description: 'ニュースをBOCCO emoに配信しました。',
      });
    } catch (error) {
      toast({
        title: 'エラー',
        description: error instanceof Error ? error.message : '配信に失敗しました。',
        variant: 'destructive',
      });
    } finally {
      setTriggering(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <Loader2 className="h-8 w-8 animate-spin" />
      </div>
    );
  }

  return (
    <div className="container mx-auto py-8 px-4">
      <div className="mb-8">
        <h1 className="text-3xl font-bold">BOCCO News Curator</h1>
        <p className="text-muted-foreground mt-2">パーソナライズされたニュースをBOCCO emoでお届け</p>
      </div>

      {/* Status Cards */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4 mb-8">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Feedly連携</CardTitle>
            {stats.feedlyConnected ? (
              <CheckCircle className="h-4 w-4 text-green-500" />
            ) : (
              <XCircle className="h-4 w-4 text-red-500" />
            )}
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {stats.feedlyConnected ? '接続済み' : '未接続'}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">BOCCO emo</CardTitle>
            {stats.boccoConfigured ? (
              <CheckCircle className="h-4 w-4 text-green-500" />
            ) : (
              <XCircle className="h-4 w-4 text-red-500" />
            )}
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {stats.boccoConfigured ? '設定済み' : '未設定'}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">登録フィード</CardTitle>
            <Rss className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.feedCount}</div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">カテゴリ</CardTitle>
            <FolderOpen className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.categoryCount}</div>
          </CardContent>
        </Card>
      </div>

      {/* Manual Delivery */}
      <Card className="mb-8">
        <CardHeader>
          <CardTitle>手動配信</CardTitle>
          <CardDescription>
            今すぐBOCCO emoにニュースを配信します
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button
            onClick={handleTriggerDelivery}
            disabled={triggering || !stats.feedlyConnected || !stats.boccoConfigured}
          >
            {triggering ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                配信中...
              </>
            ) : (
              <>
                <Play className="mr-2 h-4 w-4" />
                ニュースを配信
              </>
            )}
          </Button>
          {(!stats.feedlyConnected || !stats.boccoConfigured) && (
            <p className="text-sm text-muted-foreground mt-2">
              配信するには、FeedlyとBOCCO emoの設定を完了してください。
            </p>
          )}
        </CardContent>
      </Card>

      {/* Navigation Cards */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Link href="/feeds">
          <Card className="hover:bg-accent transition-colors cursor-pointer">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Rss className="h-5 w-5" />
                フィード管理
              </CardTitle>
              <CardDescription>フィードの優先度や配信設定を管理</CardDescription>
            </CardHeader>
          </Card>
        </Link>

        <Link href="/categories">
          <Card className="hover:bg-accent transition-colors cursor-pointer">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <FolderOpen className="h-5 w-5" />
                カテゴリ設定
              </CardTitle>
              <CardDescription>カテゴリごとの配信数を設定</CardDescription>
            </CardHeader>
          </Card>
        </Link>

        <Link href="/history">
          <Card className="hover:bg-accent transition-colors cursor-pointer">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <History className="h-5 w-5" />
                配信履歴
              </CardTitle>
              <CardDescription>過去の配信内容を確認</CardDescription>
            </CardHeader>
          </Card>
        </Link>

        <Link href="/settings">
          <Card className="hover:bg-accent transition-colors cursor-pointer">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Settings className="h-5 w-5" />
                設定
              </CardTitle>
              <CardDescription>FeedlyやBOCCO emoの接続設定</CardDescription>
            </CardHeader>
          </Card>
        </Link>
      </div>
    </div>
  );
}
