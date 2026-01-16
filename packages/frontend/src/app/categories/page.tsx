'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/use-toast';
import { getCategories, updateCategorySettings, type Category } from '@/lib/api';
import { ArrowLeft, Loader2 } from 'lucide-react';

export default function CategoriesPage() {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [categories, setCategories] = useState<Category[]>([]);
  const [updatingCategory, setUpdatingCategory] = useState<string | null>(null);

  useEffect(() => {
    async function loadCategories() {
      try {
        const data = await getCategories();
        setCategories(data.categories);
      } catch (error) {
        toast({
          title: 'エラー',
          description: 'カテゴリの取得に失敗しました。',
          variant: 'destructive',
        });
      } finally {
        setLoading(false);
      }
    }

    loadCategories();
  }, []);

  const handleUpdateCategory = async (
    categoryName: string,
    settings: {
      max_articles?: number;
      enabled?: boolean;
      display_order?: number;
    }
  ) => {
    setUpdatingCategory(categoryName);
    try {
      await updateCategorySettings(categoryName, settings);
      setCategories((prev) =>
        prev.map((c) =>
          c.category === categoryName
            ? {
                ...c,
                max_articles: settings.max_articles ?? c.max_articles,
                enabled: settings.enabled !== undefined ? (settings.enabled ? 1 : 0) : c.enabled,
                display_order: settings.display_order ?? c.display_order,
              }
            : c
        )
      );
    } catch (error) {
      toast({
        title: 'エラー',
        description: '設定の更新に失敗しました。',
        variant: 'destructive',
      });
    } finally {
      setUpdatingCategory(null);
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
      <div className="flex items-center gap-4 mb-8">
        <Link href="/">
          <Button variant="ghost" size="icon">
            <ArrowLeft className="h-4 w-4" />
          </Button>
        </Link>
        <div>
          <h1 className="text-3xl font-bold">カテゴリ設定</h1>
          <p className="text-muted-foreground mt-1">カテゴリごとの配信数を設定します</p>
        </div>
      </div>

      {categories.length === 0 ? (
        <Card>
          <CardContent className="py-8 text-center text-muted-foreground">
            カテゴリがありません。先にフィードを同期してください。
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {categories.map((category) => (
            <Card key={category.category}>
              <CardHeader className="pb-4">
                <div className="flex items-center justify-between">
                  <div>
                    <CardTitle>{category.category}</CardTitle>
                    <CardDescription>{category.feed_count} フィード</CardDescription>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm text-muted-foreground">有効:</span>
                    <Switch
                      checked={category.enabled === 1}
                      onCheckedChange={(checked) =>
                        handleUpdateCategory(category.category, { enabled: checked })
                      }
                      disabled={updatingCategory === category.category}
                    />
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                <div className="flex items-center gap-4">
                  <div className="flex items-center gap-2">
                    <span className="text-sm text-muted-foreground whitespace-nowrap">
                      最大記事数:
                    </span>
                    <Input
                      type="number"
                      min={1}
                      max={10}
                      value={category.max_articles ?? 3}
                      onChange={(e) =>
                        handleUpdateCategory(category.category, {
                          max_articles: parseInt(e.target.value) || 3,
                        })
                      }
                      className="w-20"
                      disabled={updatingCategory === category.category}
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm text-muted-foreground whitespace-nowrap">
                      表示順:
                    </span>
                    <Input
                      type="number"
                      min={0}
                      value={category.display_order ?? 0}
                      onChange={(e) =>
                        handleUpdateCategory(category.category, {
                          display_order: parseInt(e.target.value) || 0,
                        })
                      }
                      className="w-20"
                      disabled={updatingCategory === category.category}
                    />
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
