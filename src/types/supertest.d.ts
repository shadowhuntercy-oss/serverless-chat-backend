declare module 'supertest' {
  import { Server } from 'http';

  interface Response {
    status: number;
    statusCode: number;
    body: any;
    headers: Record<string, string | string[]>;
    header: Record<string, string | string[]>;
  }

  interface Request {
    get(path: string): Request;
    set(field: string, value: string): Request;
    query(params: Record<string, unknown>): Request;
    send(data: unknown): Request;
    expect(status: number): Request;
    then<TResult1 = any, TResult2 = never>(
      onfulfilled?: ((value: Response) => TResult1 | PromiseLike<TResult1>) | undefined | null,
      onrejected?: ((err: any) => TResult2 | PromiseLike<TResult2>) | undefined | null
    ): Promise<TResult1 | TResult2>;
  }

  interface SuperTest {
    (server: Server): SuperTest;
    get(path: string): Request;
    post(path: string): Request;
  }

  const supertest: SuperTest;
  export default supertest;
}