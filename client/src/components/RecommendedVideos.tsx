"use client";

import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import {
  getSuggestedVideos,
  refreshSuggestedVideos,
  type VideoSuggestion,
} from "@/api/insights";
import { ApiError } from "@/api/client";

// Extract video ID from YouTube URL
const getYouTubeThumbnail = (url: string) => {
  const videoId = url.match(
    /(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?)\/|.*[?&]v=)|youtu\.be\/)([^"&?\/\s]{11})/,
  )?.[1];
  return videoId ? `https://img.youtube.com/vi/${videoId}/mqdefault.jpg` : null;
};

/** The second action beside a view's primary: quiet, never coral. */
const QUIET_ACTION =
  "shrink-0 rounded-control px-3 py-1.5 text-sm text-foreground/60 outline-none transition-colors hover:bg-foreground/[0.06] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50";

type RefreshFailure = "paused" | "capped" | "failed";

/** What each refusal says. On the code, never the detail (ADR-0004). */
const FAILURE_MESSAGES: Record<RefreshFailure, string> = {
  paused: "AI is paused until tomorrow, so videos can’t be refreshed.",
  capped: "You’ve used today’s 5 video refreshes. Try again tomorrow.",
  failed: "Couldn’t refresh videos. Try again.",
};

function failureFor(code: string | undefined): RefreshFailure {
  if (code === "LLM_BUDGET_EXHAUSTED") return "paused";
  if (code === "VIDEO_REFRESH_LIMIT_REACHED") return "capped";
  return "failed";
}

/**
 * A plan's Recommended videos (ADR-0019). On load it reads the stored set,
 * which never calls the model. Only the Refresh videos press generates: it
 * replaces the set, and a failed refresh keeps the one already shown. Each
 * person gets 5 refreshes a day; past that the server refuses with
 * VIDEO_REFRESH_LIMIT_REACHED.
 */
export default function RecommendedVideos({ planId }: { planId: string }) {
  const [videos, setVideos] = useState<VideoSuggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [failure, setFailure] = useState<RefreshFailure | null>(null);

  useEffect(() => {
    let current = true;
    async function load() {
      setLoading(true);
      setVideos([]);
      setFailure(null);
      try {
        const stored = await getSuggestedVideos(planId);
        if (current) setVideos(stored);
      } catch (error) {
        console.error("Error fetching video suggestions:", error);
      } finally {
        if (current) setLoading(false);
      }
    }
    load();
    return () => {
      current = false;
    };
  }, [planId]);

  async function refresh() {
    setRefreshing(true);
    setFailure(null);
    try {
      setVideos(await refreshSuggestedVideos(planId));
    } catch (error) {
      const kind = failureFor(error instanceof ApiError ? error.code : undefined);
      if (kind === "failed") {
        console.error("Error refreshing video suggestions:", error);
      }
      setFailure(kind);
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <Card className="backdrop-blur-sm border-0">
      <div className="flex items-center justify-between gap-4 p-6 pb-4">
        <h2 className="text-xl font-semibold">Recommended Videos</h2>
        <button
          type="button"
          onClick={refresh}
          disabled={loading || refreshing}
          className={QUIET_ACTION}
        >
          {refreshing ? "Refreshing…" : "Refresh videos"}
        </button>
      </div>
      <div className="space-y-4 p-6 pt-0">
        {failure && (
          <p className="text-sm text-muted-foreground" role="status">
            {FAILURE_MESSAGES[failure]}
          </p>
        )}
        {loading ? (
          <div className="py-4 text-center">
            <p className="text-muted-foreground text-sm">
              Loading video suggestions...
            </p>
          </div>
        ) : videos.length > 0 ? (
          <div className="grid grid-cols-cards gap-4">
            {videos.map((video, index) => (
              <a
                key={index}
                href={video.url}
                target="_blank"
                rel="noopener noreferrer"
                className="group bg-background backdrop-blur-sm border border-border rounded-lg overflow-hidden hover:bg-muted transition-all duration-200 dark:bg-white/5 dark:border-white/10 dark:hover:bg-white/10"
              >
                <div className="relative aspect-video">
                  <img
                    src={getYouTubeThumbnail(video.url) || ""}
                    alt={video.title}
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-black/20 group-hover:bg-black/30 transition-colors flex items-center justify-center">
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      viewBox="0 0 24 24"
                      fill="currentColor"
                      className="w-8 h-8 text-white opacity-80 group-hover:opacity-100 transition-opacity"
                    >
                      <path
                        fillRule="evenodd"
                        d="M4.5 5.653c0-1.426 1.529-2.33 2.779-1.643l11.54 6.348c1.295.712 1.295 2.573 0 3.285L7.28 19.991c-1.25.687-2.779-.217-2.779-1.643V5.653z"
                        clipRule="evenodd"
                      />
                    </svg>
                  </div>
                </div>
                <div className="p-3">
                  <h4 className="text-sm font-medium mb-1 line-clamp-2">
                    {video.title}
                  </h4>
                  <p className="text-xs text-muted-foreground line-clamp-2 dark:text-gray-400">
                    {video.description}
                  </p>
                </div>
              </a>
            ))}
          </div>
        ) : (
          <div className="py-4 text-center">
            <p className="text-muted-foreground text-sm">
              No videos yet. Refresh videos to find some for this plan.
            </p>
          </div>
        )}
      </div>
    </Card>
  );
}
