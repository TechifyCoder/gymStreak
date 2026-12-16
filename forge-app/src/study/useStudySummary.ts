/**
 * React Query hooks for Study summary and recent sessions (persisted offline).
 */
import { useQuery } from "@tanstack/react-query";
import { api } from "../api/client";
import { queryKeys, STALE_TIME_MS } from "../lib/queryClient";
import type { StudySessionsListResponse, StudySummary } from "../types/api";

export function fetchStudySummary(): Promise<StudySummary> {
  return api.get<StudySummary>("/api/v1/study/summary");
}

export function fetchStudySessions(): Promise<StudySessionsListResponse> {
  return api.get<StudySessionsListResponse>("/api/v1/study/sessions?limit=30");
}

export function useStudySummary() {
  return useQuery({
    queryKey:  queryKeys.studySummary,
    queryFn:   fetchStudySummary,
    staleTime: STALE_TIME_MS,
  });
}

export function useStudySessions() {
  return useQuery({
    queryKey:  queryKeys.studySessions,
    queryFn:   fetchStudySessions,
    staleTime: STALE_TIME_MS,
  });
}
