import React, { useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import type { FieldDefinition, PostRecord, TagRecord, UserRecord } from '../types/folio';
import { fetchGraphPosts, fetchPostDetail } from '../lib/postsApi';
import { t } from '../lib/i18n';
import { Button } from './ui/button';
import { PlateEditorView } from './PlateEditorView';

interface StaffPostEditorLoaderProps {
  postIdOrSlug: string;
  fieldDefinitions: FieldDefinition[];
  availableTags: TagRecord[];
  currentUser: UserRecord;
  offlineModeActive?: boolean;
  onBackToDashboard: () => void;
  onNavigatePost: (postId: string) => void;
}

/**
 * Loads a single post plus the lightweight link/graph corpus for the editor.
 * Staff screens no longer need to download and hydrate the whole archive just
 * to open one draft.
 */
export const StaffPostEditorLoader: React.FC<StaffPostEditorLoaderProps> = ({
  postIdOrSlug,
  fieldDefinitions,
  availableTags,
  currentUser,
  offlineModeActive,
  onBackToDashboard,
  onNavigatePost,
}) => {
  const [post, setPost] = useState<PostRecord | null>(null);
  const [allPosts, setAllPosts] = useState<PostRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setPost(null);
    Promise.all([
      fetchPostDetail(postIdOrSlug),
      fetchGraphPosts().catch(() => [] as PostRecord[]),
    ])
      .then(([fetchedPost, graphPosts]) => {
        if (cancelled) return;
        setPost(fetchedPost);
        setAllPosts(graphPosts);
      })
      .catch(() => {
        if (!cancelled) setPost(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [postIdOrSlug]);

  if (loading) {
    return (
      <div className="max-w-6xl mx-auto px-6 py-16 text-center text-xs text-muted-foreground font-sans-ui">
        {t('common.loading')}
      </div>
    );
  }

  if (!post) {
    return (
      <div className="max-w-xl mx-auto px-6 py-20 text-center space-y-3 font-sans-ui">
        <h1 className="text-xl font-serif-display font-semibold text-foreground">
          {t('posts.empty.title')}
        </h1>
        <p className="text-xs text-muted-foreground">
          {t('posts.empty.desc')}
        </p>
        <Button size="sm" onClick={onBackToDashboard}>
          <ArrowRight className="w-3.5 h-3.5" />
          <span>{t('editor.action.back_to_dashboard')}</span>
        </Button>
      </div>
    );
  }

  return (
    <PlateEditorView
      key={post.id}
      post={post}
      allPosts={allPosts}
      fieldDefinitions={fieldDefinitions}
      availableTags={availableTags}
      currentUser={currentUser}
      offlineModeActive={offlineModeActive}
      onBackToDashboard={onBackToDashboard}
      onPostUpdated={(updated) => setPost(updated)}
      onNavigatePost={onNavigatePost}
    />
  );
};
