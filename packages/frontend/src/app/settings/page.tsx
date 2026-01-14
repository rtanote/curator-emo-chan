'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/components/ui/use-toast';
import { getUserSettings, updateUserSettings } from '@/lib/api';
import { ArrowLeft, Loader2, CheckCircle, XCircle, ExternalLink } from 'lucide-react';

export default function SettingsPage() {
  const { toast } = useToast();
  const searchParams = useSearchParams();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [settings, setSettings] = useState({
    feedlyConnected: false,
    feedlyUserId: null as string | null,
    boccoApiKey: '',
    boccoRoomId: '',
    deliveryStartHour: 6,
    deliveryEndHour: 9,
  });

  useEffect(() => {
    // Check for OAuth callback
    if (searchParams.get('connected') === 'true') {
      toast({
        title: 'Feedly連携完了',
        description: 'Feedlyアカウントが正常に連携されました。',
      });
    }
  }, [searchParams, toast]);

  useEffect(() => {
    async function loadSettings() {
      try {
        const data = await getUserSettings();
        setSettings({
          feedlyConnected: data.feedlyConnected,
          feedlyUserId: data.feedlyUserId,
          boccoApiKey: '',
          boccoRoomId: '',
          deliveryStartHour: data.deliveryStartHour,
          deliveryEndHour: data.deliveryEndHour,
        });
      } catch (error) {
        // User might not exist yet
        console.log('Settings not found, using defaults');
      } finally {
        setLoading(false);
      }
    }

    loadSettings();
  }, []);

  const handleSave = async () => {
    setSaving(true);
    try {
      await updateUserSettings({
        bocco_api_key: settings.boccoApiKey || undefined,
        bocco_room_id: settings.boccoRoomId || undefined,
        delivery_start_hour: settings.deliveryStartHour,
        delivery_end_hour: settings.deliveryEndHour,
      });
      toast({
        title: '保存完了',
        description: '設定を保存しました。',
      });
    } catch (error) {
      toast({
        title: 'エラー',
        description: error instanceof Error ? error.message : '保存に失敗しました。',
        variant: 'destructive',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleConnectFeedly = () => {
    window.location.href = '/api/auth/feedly';
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <Loader2 className="h-8 w-8 animate-spin" />
      </div>
    );
  }

  return (
    <div className="container mx-auto py-8 px-4 max-w-2xl">
      <div className="flex items-center gap-4 mb-8">
        <Link href="/">
          <Button variant="ghost" size="icon">
            <ArrowLeft className="h-4 w-4" />
          </Button>
        </Link>
        <div>
          <h1 className="text-3xl font-bold">設定</h1>
          <p className="text-muted-foreground mt-1">FeedlyやBOCCO emoの接続設定</p>
        </div>
      </div>

      <div className="space-y-6">
        {/* Feedly Connection */}
        <Card>
          <CardHeader>
            <CardTitle>Feedly連携</CardTitle>
            <CardDescription>FeedlyアカウントとRSSフィードを同期します</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                {settings.feedlyConnected ? (
                  <>
                    <CheckCircle className="h-5 w-5 text-green-500" />
                    <span>接続済み</span>
                    {settings.feedlyUserId && (
                      <span className="text-sm text-muted-foreground">
                        ({settings.feedlyUserId})
                      </span>
                    )}
                  </>
                ) : (
                  <>
                    <XCircle className="h-5 w-5 text-red-500" />
                    <span>未接続</span>
                  </>
                )}
              </div>
              <Button onClick={handleConnectFeedly} variant={settings.feedlyConnected ? 'outline' : 'default'}>
                <ExternalLink className="mr-2 h-4 w-4" />
                {settings.feedlyConnected ? '再接続' : 'Feedlyと連携'}
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* BOCCO emo Settings */}
        <Card>
          <CardHeader>
            <CardTitle>BOCCO emo設定</CardTitle>
            <CardDescription>BOCCO emo Platform APIの認証情報を設定します</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="bocco-api-key">APIキー</Label>
              <Input
                id="bocco-api-key"
                type="password"
                placeholder="APIキーを入力"
                value={settings.boccoApiKey}
                onChange={(e) => setSettings({ ...settings, boccoApiKey: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="bocco-room-id">ルームID</Label>
              <Input
                id="bocco-room-id"
                placeholder="ルームIDを入力"
                value={settings.boccoRoomId}
                onChange={(e) => setSettings({ ...settings, boccoRoomId: e.target.value })}
              />
            </div>
          </CardContent>
        </Card>

        {/* Delivery Time Window */}
        <Card>
          <CardHeader>
            <CardTitle>配信時間帯</CardTitle>
            <CardDescription>レーダー検知で配信を行う時間帯を設定します</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex items-center gap-4">
              <div className="space-y-2">
                <Label htmlFor="start-hour">開始時刻</Label>
                <Input
                  id="start-hour"
                  type="number"
                  min={0}
                  max={23}
                  value={settings.deliveryStartHour}
                  onChange={(e) =>
                    setSettings({ ...settings, deliveryStartHour: parseInt(e.target.value) || 0 })
                  }
                  className="w-20"
                />
              </div>
              <span className="mt-6">〜</span>
              <div className="space-y-2">
                <Label htmlFor="end-hour">終了時刻</Label>
                <Input
                  id="end-hour"
                  type="number"
                  min={0}
                  max={23}
                  value={settings.deliveryEndHour}
                  onChange={(e) =>
                    setSettings({ ...settings, deliveryEndHour: parseInt(e.target.value) || 0 })
                  }
                  className="w-20"
                />
              </div>
            </div>
            <p className="text-sm text-muted-foreground mt-2">
              {settings.deliveryStartHour}:00 〜 {settings.deliveryEndHour}:00
              の間にレーダーが検知すると配信されます
            </p>
          </CardContent>
        </Card>

        {/* Save Button */}
        <Button onClick={handleSave} disabled={saving} className="w-full">
          {saving ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              保存中...
            </>
          ) : (
            '設定を保存'
          )}
        </Button>
      </div>
    </div>
  );
}
