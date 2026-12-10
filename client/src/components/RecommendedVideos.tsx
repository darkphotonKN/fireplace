"use client";

import { Card } from "@/components/ui/card";
import { getSuggestedVideos, type VideoSuggestion } from "@/api/insights";
import { useEffect, useState } from "react";

// Extract video ID from YouTube URL
const getYouTubeThumbnail = (url: string) => {
  const videoId = url.match(
    /(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?)\/|.*[?&]v=)|youtu\.be\/)([^"&?\/\s]{11})/,
  )?.[1];
  return videoId ? `https://img.youtube.com/vi/${videoId}/mqdefault.jpg` : null;
};

/**
 * The Recommended videos section (FS-QMRB1 R21): it fetches its suggestions
 * when it mounts, so the plan layout mounts it only while `videos` is in a
 * row. A hidden Recommended videos makes no `getSuggestedVideos` call at all.
 */
export default function RecommendedVideos({ planId }: { planId: string }) {
  const [loadingVideos, setLoadingVideos] = useState(false);
  const [videoSuggestions, setVideoSuggestions] = useState<VideoSuggestion[]>(
    [],
  );

  useEffect(() => {
    async function loadVideoSuggestions() {
      if (!planId) return;

      setLoadingVideos(true);
      setVideoSuggestions([]);

      try {
        setVideoSuggestions(await getSuggestedVideos(planId));
      } catch (error) {
        console.error("Error fetching video suggestions:", error);
      } finally {
        setLoadingVideos(false);
      }
    }

    loadVideoSuggestions();
  }, [planId]);

  return (
    <Card className="backdrop-blur-sm border-0">
      <h2 className="text-xl font-semibold p-6 pb-4">
        Recommended Videos
      </h2>
      <div className="space-y-4 p-6 pt-0">
        {loadingVideos ? (
          <div className="py-4 text-center">
            <p className="text-muted-foreground text-sm">
              Loading video suggestions...
            </p>
          </div>
        ) : videoSuggestions.length > 0 ? (
          <div className="grid grid-cols-cards gap-4">
            {videoSuggestions.map((video, index) => (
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
              No video suggestions available.
            </p>
          </div>
        )}
      </div>
    </Card>
  );
}
