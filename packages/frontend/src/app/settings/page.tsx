'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/components/ui/use-toast';
import { getUserSettings, updateUserSettings, getBoccoRooms, type BoccoRoom } from '@/lib/api';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ArrowLeft, Loader2, CheckCircle, XCircle, ExternalLink, RefreshCw } from 'lucide-react';
import { Switch } from '@/components/ui/switch';

export default function SettingsPage() {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadingRooms, setLoadingRooms] = useState(false);
  const [boccoRooms, setBoccoRooms] = useState<BoccoRoom[]>([]);
  const [settings, setSettings] = useState({
    feedlyConnected: false,
    feedlyUserId: '',
    feedlyAccessToken: '',
    feedlyRefreshToken: '',
    boccoConnected: false,
    boccoAccessToken: '',
    boccoRefreshToken: '',
    boccoRoomId: '',
    deliveryStartHour: 6,
    deliveryEndHour: 9,
    markFeedlyRead: false,
  });

  useEffect(() => {
    async function loadSettings() {
      try {
        const data = await getUserSettings();
        setSettings({
          feedlyConnected: data.feedlyConnected,
          feedlyUserId: data.feedlyUserId ?? '',
          feedlyAccessToken: '',
          feedlyRefreshToken: '',
          boccoConnected: data.boccoConfigured,
          boccoAccessToken: '',
          boccoRefreshToken: '',
          boccoRoomId: '',
          deliveryStartHour: data.deliveryStartHour,
          deliveryEndHour: data.deliveryEndHour,
          markFeedlyRead: data.markFeedlyRead ?? false,
        });

        // Try to load BOCCO rooms if connected
        if (data.boccoConfigured) {
          try {
            const roomsData = await getBoccoRooms();
            setBoccoRooms(roomsData.rooms);
            if (roomsData.currentRoomId) {
              setSettings((prev) => ({ ...prev, boccoRoomId: roomsData.currentRoomId! }));
            }
          } catch {
            // Ignore room loading errors
          }
        }
      } catch (error) {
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
        feedly_user_id: settings.feedlyUserId || undefined,
        feedly_access_token: settings.feedlyAccessToken || undefined,
        feedly_refresh_token: settings.feedlyRefreshToken || undefined,
        bocco_access_token: settings.boccoAccessToken || undefined,
        bocco_refresh_token: settings.boccoRefreshToken || undefined,
        bocco_room_id: settings.boccoRoomId || undefined,
        delivery_start_hour: settings.deliveryStartHour,
        delivery_end_hour: settings.deliveryEndHour,
        mark_feedly_read: settings.markFeedlyRead,
      });
      toast({
        title: '保存完了',
        description: '設定を保存しました。',
      });
      // Update connected status
      if (settings.feedlyAccessToken) {
        setSettings((prev) => ({ ...prev, feedlyConnected: true }));
      }
      if (settings.boccoAccessToken) {
        setSettings((prev) => ({ ...prev, boccoConnected: true }));
        // Reload rooms after saving new BOCCO token
        handleLoadRooms();
      }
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

  const handleLoadRooms = async () => {
    setLoadingRooms(true);
    try {
      const roomsData = await getBoccoRooms();
      setBoccoRooms(roomsData.rooms);
      if (roomsData.currentRoomId) {
        setSettings((prev) => ({ ...prev, boccoRoomId: roomsData.currentRoomId! }));
      }
      toast({
        title: 'ルーム取得完了',
        description: `${roomsData.rooms.length}件のルームが見つかりました。`,
      });
    } catch (error) {
      toast({
        title: 'エラー',
        description: error instanceof Error ? error.message : 'ルームの取得に失敗しました。',
        variant: 'destructive',
      });
    } finally {
      setLoadingRooms(false);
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
        {/* Feedly Settings */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              Feedly連携
              {settings.feedlyConnected ? (
                <CheckCircle className="h-5 w-5 text-green-500" />
              ) : (
                <XCircle className="h-5 w-5 text-red-500" />
              )}
            </CardTitle>
            <CardDescription>
              <a
                href="https://feedly.com/v3/auth/dev"
                target="_blank"
                rel="noopener noreferrer"
                className="text-blue-500 hover:underline inline-flex items-center gap-1"
              >
                Feedly Developer Portal
                <ExternalLink className="h-3 w-3" />
              </a>
              からトークンを取得して入力してください
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="feedly-user-id">ユーザーID</Label>
              <Input
                id="feedly-user-id"
                placeholder="Feedly User ID"
                value={settings.feedlyUserId}
                onChange={(e) => setSettings({ ...settings, feedlyUserId: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="feedly-access-token">アクセストークン</Label>
              <Input
                id="feedly-access-token"
                type="password"
                placeholder="Access Token"
                value={settings.feedlyAccessToken}
                onChange={(e) => setSettings({ ...settings, feedlyAccessToken: e.target.value })}
              />
              <p className="text-xs text-muted-foreground">
                {settings.feedlyConnected ? '変更する場合のみ入力' : '必須'}
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="feedly-refresh-token">リフレッシュトークン</Label>
              <Input
                id="feedly-refresh-token"
                type="password"
                placeholder="Refresh Token"
                value={settings.feedlyRefreshToken}
                onChange={(e) => setSettings({ ...settings, feedlyRefreshToken: e.target.value })}
              />
              <p className="text-xs text-muted-foreground">
                {settings.feedlyConnected ? '変更する場合のみ入力' : '必須'}
              </p>
            </div>
          </CardContent>
        </Card>

        {/* BOCCO emo Settings */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              BOCCO emo設定
              {settings.boccoConnected ? (
                <CheckCircle className="h-5 w-5 text-green-500" />
              ) : (
                <XCircle className="h-5 w-5 text-red-500" />
              )}
            </CardTitle>
            <CardDescription>
              BOCCO emo Platform APIの認証情報を設定します。
              <a
                href="https://platform-api.bocco.me/dashboard/api-docs"
                target="_blank"
                rel="noopener noreferrer"
                className="text-blue-500 hover:underline inline-flex items-center gap-1 ml-1"
              >
                API Docs
                <ExternalLink className="h-3 w-3" />
              </a>
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="bocco-access-token">アクセストークン</Label>
              <Input
                id="bocco-access-token"
                type="password"
                placeholder="Access Token"
                value={settings.boccoAccessToken}
                onChange={(e) => setSettings({ ...settings, boccoAccessToken: e.target.value })}
              />
              <p className="text-xs text-muted-foreground">
                {settings.boccoConnected ? '変更する場合のみ入力' : '必須'}
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="bocco-refresh-token">リフレッシュトークン</Label>
              <Input
                id="bocco-refresh-token"
                type="password"
                placeholder="Refresh Token"
                value={settings.boccoRefreshToken}
                onChange={(e) => setSettings({ ...settings, boccoRefreshToken: e.target.value })}
              />
              <p className="text-xs text-muted-foreground">
                {settings.boccoConnected ? '変更する場合のみ入力' : '必須'}
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="bocco-room-id">ルーム選択</Label>
              <div className="flex gap-2">
                {boccoRooms.length > 0 ? (
                  <Select
                    value={settings.boccoRoomId}
                    onValueChange={(value) => setSettings({ ...settings, boccoRoomId: value })}
                  >
                    <SelectTrigger className="flex-1">
                      <SelectValue placeholder="ルームを選択" />
                    </SelectTrigger>
                    <SelectContent>
                      {boccoRooms.map((room) => (
                        <SelectItem key={room.uuid} value={room.uuid}>
                          {room.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <Input
                    id="bocco-room-id"
                    placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                    value={settings.boccoRoomId}
                    onChange={(e) => setSettings({ ...settings, boccoRoomId: e.target.value })}
                    className="flex-1"
                  />
                )}
                <Button
                  variant="outline"
                  size="icon"
                  onClick={handleLoadRooms}
                  disabled={loadingRooms || !settings.boccoConnected}
                  title="ルーム一覧を取得"
                >
                  {loadingRooms ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <RefreshCw className="h-4 w-4" />
                  )}
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                {settings.boccoConnected
                  ? 'ボタンをクリックしてルーム一覧を取得'
                  : 'アクセストークンを設定後、保存してからルームを取得できます'}
              </p>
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

        {/* Feedly Read Settings */}
        <Card>
          <CardHeader>
            <CardTitle>Feedly既読設定</CardTitle>
            <CardDescription>配信した記事のFeedly上での扱いを設定します</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex items-center justify-between">
              <div className="space-y-0.5">
                <Label htmlFor="mark-feedly-read">配信した記事を既読にする</Label>
                <p className="text-sm text-muted-foreground">
                  有効にすると、配信した記事がFeedlyで既読になります
                </p>
              </div>
              <Switch
                id="mark-feedly-read"
                checked={settings.markFeedlyRead}
                onCheckedChange={(checked) =>
                  setSettings({ ...settings, markFeedlyRead: checked })
                }
              />
            </div>
            <p className="text-xs text-muted-foreground mt-4">
              無効の場合でも、同じ記事が2回配信されることはありません（内部で配信済み記事を追跡しています）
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
