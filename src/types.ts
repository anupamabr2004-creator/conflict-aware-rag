export interface DocumentInfo {
  id: string;
  title: string;
  publishDate: string;
  priority: 'high' | 'medium' | 'low';
  size: number;
  type: string;
  chunksCount: number;
}

export interface Chunk {
  id: string;
  docTitle: string;
  text: string;
  score: number;
  priority: 'high' | 'medium' | 'low';
  publishDate: string;
}

export interface Conflict {
  topic: string;
  claimA: string;
  sourceA: string;
  claimB: string;
  sourceB: string;
  analysis: string;
}

export interface Ranking {
  docTitle: string;
  compositeScore: number;
  reasoning: string;
}

export interface Dialogue {
  agent: string;
  message: string;
}

export interface QueryResult {
  retrieval: {
    agentLogs: string;
    summary: string;
  };
  contradictions: {
    hasConflicts: boolean;
    conflicts: Conflict[];
    agentLogs: string;
  };
  ranking: {
    agentLogs: string;
    rankings: Ranking[];
  };
  verdict: {
    answer: string;
    confidence: number;
    explanation: string;
    agentLogs: string;
  };
  agentDialogue: Dialogue[];
  retrievedChunks: Chunk[];
}
