'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/use-toast';
import { getDeliveryHistory, type DeliveryLog } from '@/lib/api';
import { ArrowLeft, Loader2, Calendar, MessageSquare } from 'lucide-react';

export default function HistoryPage() {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [logs, setLogs] = useState<DeliveryLog[]>([]);

  useEffect(() => {
    async function loadHistory() {
      try {
        const data = await getDeliveryHistory(50);
        setLogs(data.logs);
      } catch (error) {
        toast({
          title: 'エラー',
          description: '履歴の取得に失敗しました。',
          variant: 'destructive',
        });
      } finally {
        setLoading(false);
      }
    }

    loadHistory();
  }, []);

  // Group logs by date
  const logsByDate = logs.reduce(
    (acc, log) => {
      const date = new Date(log.delivered_at).toLocaleDateString('ja-JP');
      if (!acc[date]) {
        acc[date] = [];
      }
      acc[date].push(log);
      return acc;
    },
    {} as Record<string, DeliveryLog[]>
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
        <div>
          <h1 className="text-3xl font-bold">配信履歴</h1>
          <p className="text-muted-foreground mt-1">過去の配信内容を確認します</p>
        </div>
      </div>

      {logs.length === 0 ? (
        <Card>
          <CardContent className="py-8 text-center text-muted-foreground">
            配信履歴がありません。
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-6">
          {Object.entries(logsByDate).map(([date, dateLogs]) => (
            <div key={date}>
              <div className="flex items-center gap-2 mb-4">
                <Calendar className="h-4 w-4 text-muted-foreground" />
                <h2 className="text-lg font-semibold">{date}</h2>
              </div>
              <div className="space-y-4">
                {dateLogs.map((log) => (
                  <Card key={log.id}>
                    <CardHeader className="pb-2">
                      <div className="flex items-center justify-between">
                        <CardTitle className="text-base">{log.category || '一般'}</CardTitle>
                        <CardDescription>
                          {new Date(log.delivered_at).toLocaleTimeString('ja-JP')}
                        </CardDescription>
                      </div>
                      {log.article_count && (
                        <CardDescription>{log.article_count} 記事</CardDescription>
                      )}
                    </CardHeader>
                    {log.message_text && (
                      <CardContent>
                        <div className="flex gap-2">
                          <MessageSquare className="h-4 w-4 text-muted-foreground shrink-0 mt-0.5" />
                          <p className="text-sm">{log.message_text}</p>
                        </div>
                      </CardContent>
                    )}
                  </Card>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
