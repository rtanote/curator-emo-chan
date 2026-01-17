'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import {
  getUserSettings,
  getFeeds,
  getCategories,
  getDeliveryHistory,
  triggerDelivery,
  getDeliveryStatus,
  getPendingDeliveries,
  preGenerateDelivery,
  resetTodayDelivery,
  type PendingDelivery,
} from '@/lib/api';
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
  RefreshCw,
  Clock,
  RotateCcw,
} from 'lucide-react';

export default function Dashboard() {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [triggering, setTriggering] = useState(false);
  const [preGenerating, setPreGenerating] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [stats, setStats] = useState({
    feedlyConnected: false,
    boccoConfigured: false,
    feedCount: 0,
    categoryCount: 0,
    recentDeliveries: 0,
  });
  const [deliveryStatus, setDeliveryStatus] = useState<{
    date: string;
    delivered: boolean;
    deliveredAt: string | null;
  } | null>(null);
  const [pendingDeliveries, setPendingDeliveries] = useState<PendingDelivery[]>([]);

  const loadData = async () => {
    try {
      const [settings, feedsData, categoriesData, historyData, statusData, pendingData] =
        await Promise.all([
          getUserSettings().catch(() => null),
          getFeeds().catch(() => ({ feeds: [] })),
          getCategories().catch(() => ({ categories: [] })),
          getDeliveryHistory(5).catch(() => ({ logs: [] })),
          getDeliveryStatus().catch(() => null),
          getPendingDeliveries().catch(() => ({ pending: [] })),
        ]);

      setStats({
        feedlyConnected: settings?.feedlyConnected ?? false,
        boccoConfigured: settings?.boccoConfigured ?? false,
        feedCount: feedsData.feeds.length,
        categoryCount: categoriesData.categories.length,
        recentDeliveries: historyData.logs.length,
      });
      setDeliveryStatus(statusData);
      setPendingDeliveries(pendingData.pending);
    } catch (error) {
      console.error('Failed to load stats:', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleTriggerDelivery = async () => {
    setTriggering(true);
    try {
      await triggerDelivery();
      toast({
        title: '配信開始',
        description: 'ニュースの配信を開始しました。',
      });
      // Reload data after a short delay
      setTimeout(loadData, 3000);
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

  const handlePreGenerate = async () => {
    setPreGenerating(true);
    try {
      const result = await preGenerateDelivery();
      toast({
        title: '事前生成完了',
        description: `${result.count ?? 0}件のコンテンツを生成しました。`,
      });
      // Reload data immediately after completion
      await loadData();
    } catch (error) {
      toast({
        title: 'エラー',
        description: error instanceof Error ? error.message : '事前生成に失敗しました。',
        variant: 'destructive',
      });
    } finally {
      setPreGenerating(false);
    }
  };

  const handleResetToday = async () => {
    setResetting(true);
    try {
      await resetTodayDelivery();
      toast({
        title: 'リセット完了',
        description: '本日の配信状態をリセットしました。',
      });
      await loadData();
    } catch (error) {
      toast({
        title: 'エラー',
        description: error instanceof Error ? error.message : 'リセットに失敗しました。',
        variant: 'destructive',
      });
    } finally {
      setResetting(false);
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

      {/* Today's Delivery Status */}
      <Card className="mb-8">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Clock className="h-5 w-5" />
            本日の配信状態
          </CardTitle>
          <CardDescription>
            {deliveryStatus?.date ?? new Date().toISOString().split('T')[0]}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex items-center gap-4 mb-4">
            <div className="flex items-center gap-2">
              {deliveryStatus?.delivered ? (
                <>
                  <CheckCircle className="h-5 w-5 text-green-500" />
                  <span className="font-medium">配信済み</span>
                  {deliveryStatus.deliveredAt && (
                    <span className="text-sm text-muted-foreground">
                      ({new Date(deliveryStatus.deliveredAt).toLocaleTimeString('ja-JP')})
                    </span>
                  )}
                </>
              ) : (
                <>
                  <XCircle className="h-5 w-5 text-yellow-500" />
                  <span className="font-medium">未配信</span>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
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
                  今すぐ配信
                </>
              )}
            </Button>

            <Button
              variant="outline"
              onClick={handlePreGenerate}
              disabled={preGenerating || !stats.feedlyConnected}
            >
              {preGenerating ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  生成中...
                </>
              ) : (
                <>
                  <RefreshCw className="mr-2 h-4 w-4" />
                  事前生成
                </>
              )}
            </Button>

            <Button variant="outline" onClick={handleResetToday} disabled={resetting}>
              {resetting ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  リセット中...
                </>
              ) : (
                <>
                  <RotateCcw className="mr-2 h-4 w-4" />
                  リセット
                </>
              )}
            </Button>
          </div>

          {(!stats.feedlyConnected || !stats.boccoConfigured) && (
            <p className="text-sm text-muted-foreground mt-4">
              配信するには、FeedlyとBOCCO emoの設定を完了してください。
            </p>
          )}
        </CardContent>
      </Card>

      {/* Pending Deliveries Preview */}
      {pendingDeliveries.length > 0 && (
        <Card className="mb-8">
          <CardHeader>
            <CardTitle>事前生成済みコンテンツ</CardTitle>
            <CardDescription>
              レーダーセンサーで検知時に配信される内容（{pendingDeliveries.filter((p) => p.delivered === 0).length}件未配信）
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {pendingDeliveries.map((delivery) => (
                <div
                  key={delivery.id}
                  className={`p-3 rounded-lg border ${
                    delivery.delivered ? 'bg-muted/50 opacity-60' : 'bg-background'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-sm font-medium">
                      {delivery.category === '__greeting__' ? '挨拶' : delivery.category}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {delivery.delivered ? (
                        <span className="text-green-600">配信済み</span>
                      ) : (
                        <span className="text-yellow-600">待機中</span>
                      )}
                    </span>
                  </div>
                  <p className="text-sm text-muted-foreground line-clamp-2">
                    {delivery.message_text}
                  </p>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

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
