export interface HttpRequestInit {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
}

export interface HttpResponse {
  ok: boolean;
  status: number;
  statusText: string;
  json(): Promise<unknown>;
  text(): Promise<string>;
}

export type HttpFetch = (input: string, init?: HttpRequestInit) => Promise<HttpResponse>;

export const defaultHttpFetch: HttpFetch = async (input, init) => fetch(input, init);
