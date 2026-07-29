export type NewsTaskStatus = "pending" | "in_progress" | "blocked" | "completed" | "failed";

export type SourceTier =
  | "official"
  | "regulator"
  | "exchange"
  | "wire"
  | "financial_media"
  | "research"
  | "secondary"
  | "social"
  | "unknown";

export type Confidence = "high" | "medium" | "low";

export type FactType =
  | "event"
  | "policy"
  | "market_move"
  | "macro_indicator"
  | "company"
  | "geopolitical"
  | "unknown";

export type FactExtractionMethod = "heuristic" | "llm" | "llm_fallback";

export interface AgentProfile {
  id: string;
  name: string;
  shortName: string;
  domain: string;
  persona: string;
  boundaries: string[];
  forbiddenActions: string[];
  reportingPrinciples: string[];
  sourcePolicy: {
    minimumIndependentSources: number;
    preferredTiers: SourceTier[];
    highImpactRequiredTiers: SourceTier[];
  };
}

export interface NewsTaskInput {
  topic: string;
  region?: string;
  timeRange?: string;
  reportType?: "news" | "background" | "impact_analysis" | "briefing";
  audience?: string;
  language?: "zh-CN" | "en";
}

export interface NewsTask {
  id: string;
  title: string;
  objective: string;
  queries: string[];
  expectedOutput: string;
  completionCriteria: string[];
  status: NewsTaskStatus;
}

export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
  publishedAt?: string;
  sourceName?: string;
  rawText?: string;
}

export interface SourceDocument {
  id: string;
  title: string;
  url: string;
  sourceName: string;
  tier: SourceTier;
  publishedAt?: string;
  fetchedAt: string;
  summary: string;
  text: string;
  regionTags: string[];
}

export interface ExtractedFact {
  id: string;
  key: string;
  statement: string;
  type: FactType;
  entities: string[];
  regionTags: string[];
  numericValues: number[];
  sourceDocumentId: string;
  evidence: string;
  confidence: Confidence;
  extractionMethod?: FactExtractionMethod;
}

export interface VerificationResult {
  factKey: string;
  status: "verified" | "single_source" | "conflicting";
  confidence: Confidence;
  supportingFactIds: string[];
  conflictingFactIds: string[];
  rationale: string;
}

export type EntityType = "org" | "person" | "instrument" | "location" | "policy" | "event" | "other";

export type RelationType =
  | "related_to"
  | "impacts"
  | "announced_by"
  | "located_in"
  | "mentions"
  | "conflicts_with";

export interface GraphEntity {
  id: string;
  name: string;
  type: EntityType;
  description?: string;
  sourceDocumentIds: string[];
  factIds: string[];
  confidence: Confidence;
  createdAt: string;
  updatedAt: string;
}

export interface GraphRelation {
  id: string;
  fromEntityId: string;
  toEntityId: string;
  type: RelationType;
  evidence: string;
  sourceDocumentId?: string;
  factId?: string;
  confidence: Confidence;
  status: "active" | "conflict";
  createdAt: string;
}

export interface RetrievedGraphEvidence {
  entity: GraphEntity;
  relations: GraphRelation[];
  score: number;
}

export interface MemoryChunk {
  id: string;
  text: string;
  sourceDocumentId?: string;
  factId?: string;
  tags: string[];
  createdAt: string;
  /** Optional dense embedding for hybrid / vector retrieval. */
  embedding?: number[];
}

export type MemoryRetrieveMode = "keyword" | "hybrid" | "vector";

export interface MemoryRetrieveOptions {
  mode?: MemoryRetrieveMode;
  queryEmbedding?: number[];
  keywordWeight?: number;
  vectorWeight?: number;
  minScore?: number;
}

export interface RetrievedMemory {
  chunk: MemoryChunk;
  score: number;
  keywordScore?: number;
  vectorScore?: number;
}

export type KnowledgeStatus = "sufficient" | "partial" | "gap";

export interface MemoryAnswerCitation {
  chunkId: string;
  text: string;
  score: number;
  kind: "fact" | "source" | "other";
  sourceDocumentId?: string;
  factId?: string;
  title?: string;
  url?: string;
  sourceName?: string;
  tier?: SourceTier;
}

export interface MemoryAnswer {
  id: string;
  question: string;
  answer: string;
  confidence: Confidence;
  knowledgeStatus: KnowledgeStatus;
  knownFromMemory: string[];
  knowledgeGaps: string[];
  citations: MemoryAnswerCitation[];
  suggestedLearningQueries: string[];
  retrievedCount: number;
  graphEvidence: RetrievedGraphEvidence[];
  generatedAt: string;
}

export interface NewsReport {
  id: string;
  title: string;
  lead: string;
  body: string;
  riskNotes: string[];
  citations: SourceDocument[];
  confidence: Confidence;
  generatedAt: string;
}

export interface ObservationSnapshot {
  taskStatus: Record<NewsTaskStatus, number>;
  sourceCount: number;
  sourceTierCounts: Partial<Record<SourceTier, number>>;
  factCount: number;
  verificationCount: number;
  conflictCount: number;
  lowConfidenceCount: number;
}

export interface SearchAdapter {
  search(query: string): Promise<SearchResult[]>;
}
