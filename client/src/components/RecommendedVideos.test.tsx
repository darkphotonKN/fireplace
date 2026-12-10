import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

/**
 * A plan's Recommended videos (ADR-0019): the page reads the stored set on
 * load, which never generates, and only the Refresh videos press asks for
 * new ones.
 */

const getSuggestedVideos = vi.fn();
const refreshSuggestedVideos = vi.fn();

vi.mock('@/api/insights', () => ({
  getSuggestedVideos: (...a: unknown[]) => getSuggestedVideos(...a),
  refreshSuggestedVideos: (...a: unknown[]) => refreshSuggestedVideos(...a),
}));

import RecommendedVideos from './RecommendedVideos';
import { ApiError } from '@/api/client';

const video = (title: string) => ({
  title,
  url: `https://www.youtube.com/watch?v=${title.padEnd(11, 'x').slice(0, 11)}`,
  source: '',
  type: '',
  description: `${title} description`,
});

beforeEach(() => {
  getSuggestedVideos.mockReset().mockResolvedValue([]);
  refreshSuggestedVideos.mockReset().mockResolvedValue([]);
});

describe('RecommendedVideos on load', () => {
  it('should show the stored videos and never refresh them', async () => {
    getSuggestedVideos.mockResolvedValue([video('Go channels')]);

    render(<RecommendedVideos planId="plan-1" />);

    expect(await screen.findByText('Go channels')).toBeInTheDocument();
    expect(getSuggestedVideos).toHaveBeenCalledTimes(1);
    expect(getSuggestedVideos).toHaveBeenCalledWith('plan-1');
    expect(refreshSuggestedVideos).not.toHaveBeenCalled();
  });

  it('should offer Refresh videos when none are stored, without generating', async () => {
    render(<RecommendedVideos planId="plan-1" />);

    expect(
      await screen.findByText('No videos yet. Refresh videos to find some for this plan.')
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Refresh videos' })).toBeInTheDocument();
    expect(refreshSuggestedVideos).not.toHaveBeenCalled();
  });
});

describe('RecommendedVideos on Refresh videos', () => {
  it('should ask for new videos once and show them in place of the last set', async () => {
    getSuggestedVideos.mockResolvedValue([video('Old one')]);
    refreshSuggestedVideos.mockResolvedValue([video('New one')]);
    render(<RecommendedVideos planId="plan-1" />);
    await screen.findByText('Old one');

    fireEvent.click(screen.getByRole('button', { name: 'Refresh videos' }));

    expect(await screen.findByText('New one')).toBeInTheDocument();
    expect(screen.queryByText('Old one')).toBeNull();
    expect(refreshSuggestedVideos).toHaveBeenCalledTimes(1);
    expect(refreshSuggestedVideos).toHaveBeenCalledWith('plan-1');
  });

  it('should say AI is paused over the budget and keep the videos it had', async () => {
    getSuggestedVideos.mockResolvedValue([video('Kept one')]);
    refreshSuggestedVideos.mockRejectedValue(
      new ApiError({ code: 'LLM_BUDGET_EXHAUSTED', status: 429, detail: 'whatever' } as never, 429)
    );
    render(<RecommendedVideos planId="plan-1" />);
    await screen.findByText('Kept one');

    fireEvent.click(screen.getByRole('button', { name: 'Refresh videos' }));

    expect(
      await screen.findByText('AI is paused until tomorrow, so videos can’t be refreshed.')
    ).toBeInTheDocument();
    expect(screen.getByText('Kept one')).toBeInTheDocument();
  });

  it('should say today\'s refreshes are used up over the daily cap, and keep the videos it had', async () => {
    getSuggestedVideos.mockResolvedValue([video('Kept one')]);
    refreshSuggestedVideos.mockRejectedValue(
      new ApiError({ code: 'VIDEO_REFRESH_LIMIT_REACHED', status: 429, detail: 'whatever' } as never, 429)
    );
    render(<RecommendedVideos planId="plan-1" />);
    await screen.findByText('Kept one');

    fireEvent.click(screen.getByRole('button', { name: 'Refresh videos' }));

    expect(
      await screen.findByText('You’ve used today’s 5 video refreshes. Try again tomorrow.')
    ).toBeInTheDocument();
    expect(screen.getByText('Kept one')).toBeInTheDocument();
  });

  it('should say the refresh failed on any other error, and keep the videos it had', async () => {
    getSuggestedVideos.mockResolvedValue([video('Kept one')]);
    refreshSuggestedVideos.mockRejectedValue(
      new ApiError({ code: 'SERVICE_UNAVAILABLE', status: 503, detail: 'down' } as never, 503)
    );
    render(<RecommendedVideos planId="plan-1" />);
    await screen.findByText('Kept one');

    fireEvent.click(screen.getByRole('button', { name: 'Refresh videos' }));

    expect(
      await screen.findByText('Couldn’t refresh videos. Try again.')
    ).toBeInTheDocument();
    expect(screen.getByText('Kept one')).toBeInTheDocument();
  });
});
