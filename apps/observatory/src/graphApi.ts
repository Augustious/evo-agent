export interface GraphEntityView {
  id: string;
  name: string;
  type: string;
  aliases?: string[];
}

export interface GraphRelationView {
  id: string;
  fromEntityId: string;
  toEntityId: string;
  type: string;
  status?: string;
  confidence?: string;
}

export interface AgentGraphPayload {
  agentId: string;
  entities: GraphEntityView[];
  relations: GraphRelationView[];
  totals: {
    entities: number;
    relations: number;
    conflicts: number;
  };
}

export async function fetchAgentGraph(agentId: string): Promise<AgentGraphPayload> {
  const response = await fetch(`/api/agents/${encodeURIComponent(agentId)}/graph`);
  if (!response.ok) {
    try {
      const data = (await response.json()) as { error?: string };
      throw new Error(data.error || `HTTP ${response.status}`);
    } catch (error) {
      if (error instanceof Error && !error.message.startsWith("HTTP")) throw error;
      throw new Error(`HTTP ${response.status}`);
    }
  }
  return response.json() as Promise<AgentGraphPayload>;
}
