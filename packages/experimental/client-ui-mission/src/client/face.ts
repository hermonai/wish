/** What the Missions page receives from its plugin: observable Host state and the mission actions. */
import type { HostObservable, PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {
  AnnotateRequest, AnnotationId, AttentionId, CandidateFileDiff, CandidateId, CreateCandidateRequest, CreateMissionRequest,
  IntegrationPlan, MissionBoard, MissionDetail, MissionId, MissionTransitionRequest,
} from '../types.ts'
import type { Followed } from './source.ts'
import type { MissionPageKey } from './locales.ts'

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    /** Missions page copy. */
    'mission.page': MissionPageKey
  }
}

/** Translate function of the page's namespace. */
export type T = PropsLocale<'mission.page'>['t']

/** Result of one action: its value, or a localized message for the person. */
export type Outcome<V> = { readonly ok: true; readonly value: V } | { readonly ok: false; readonly message: string }

/** Every mission action the page offers; each one acts as the owner on the Host. */
export interface MissionActions {
  readonly create: (request: CreateMissionRequest) => Promise<Outcome<MissionId>>
  readonly transition: (request: MissionTransitionRequest) => Promise<Outcome<void>>
  readonly addCandidate: (request: CreateCandidateRequest) => Promise<Outcome<CandidateId>>
  readonly start: (candidateId: CandidateId) => Promise<Outcome<void>>
  readonly cancel: (candidateId: CandidateId) => Promise<Outcome<void>>
  readonly verify: (missionId: MissionId, candidateIds: CandidateId[] | null) => Promise<Outcome<number>>
  readonly fileDiff: (candidateId: CandidateId, path: string) => Promise<Outcome<CandidateFileDiff>>
  readonly annotate: (request: AnnotateRequest) => Promise<Outcome<AnnotationId>>
  readonly settleAnnotation: (annotationId: AnnotationId, change: 'deleted' | 'resolved') => Promise<Outcome<void>>
  readonly submitReview: (candidateId: CandidateId) => Promise<Outcome<void>>
  readonly select: (missionId: MissionId, candidateId: CandidateId, exception: string | null) => Promise<Outcome<void>>
  readonly reject: (candidateId: CandidateId, reason: string) => Promise<Outcome<void>>
  readonly answer: (attentionId: AttentionId, optionId: string | null) => Promise<Outcome<void>>
  readonly cleanup: (candidateId: CandidateId, preserveUnrecorded: boolean) => Promise<Outcome<void>>
  readonly prepareIntegration: (missionId: MissionId) => Promise<Outcome<IntegrationPlan>>
}

/** Injected face of the Missions page. */
export interface MissionPageInjected {
  readonly hooks: { readonly board: HostObservable<Followed<MissionBoard>> }
  /**
   * The followed detail of one mission; the same mission always yields the same source.
   * @param missionId - the mission.
   * @returns its observable detail, `null` once the mission no longer exists.
   */
  readonly detailOf: (missionId: MissionId) => HostObservable<Followed<MissionDetail | null>>
  readonly actions: MissionActions
}
