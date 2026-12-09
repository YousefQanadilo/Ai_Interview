import express, { type Request, type Response } from 'express';
import type { InterviewSession } from '../types/interview';
import { SessionNotFoundError, SessionValidationError, validateInterviewSession } from './sessionValidation';

/** Every operation is scoped to the owner, so users only ever see their own sessions. */
export interface SessionHistoryRepository {
  list(ownerId: string): Promise<InterviewSession[]>;
  get(ownerId: string, id: string): Promise<InterviewSession | null>;
  save(ownerId: string, session: InterviewSession): Promise<InterviewSession>;
  update(ownerId: string, id: string, session: InterviewSession): Promise<InterviewSession>;
}

/** Set by the owner identity middleware; refusing here keeps a missing middleware from exposing data. */
function ownerOf(response: Response): string {
  const ownerId: unknown = response.locals.ownerId;
  if (typeof ownerId !== 'string' || ownerId.length === 0) throw new MissingOwnerError();
  return ownerId;
}

class MissingOwnerError extends Error {}

function sendError(response: Response, error: unknown): void {
  if (error instanceof SessionValidationError) {
    response.status(400).json({ error: error.message });
    return;
  }
  if (error instanceof SessionNotFoundError) {
    response.status(404).json({ error: error.message });
    return;
  }
  if (error instanceof MissingOwnerError) {
    response.status(401).json({ error: 'Session owner is required' });
    return;
  }
  // Keep internal database details out of the public API response.
  response.status(500).json({ error: 'Could not access interview sessions' });
}

export function createSessionRouter(repository: SessionHistoryRepository): express.Router {
  const router = express.Router();

  router.get('/', async (_request: Request, response: Response) => {
    try {
      response.json({ sessions: await repository.list(ownerOf(response)) });
    } catch (error) {
      sendError(response, error);
    }
  });

  router.post('/', async (request: Request, response: Response) => {
    try {
      validateInterviewSession(request.body);
      const session = await repository.save(ownerOf(response), request.body);
      response.status(201).json({ session });
    } catch (error) {
      sendError(response, error);
    }
  });

  router.get('/:id', async (request: Request, response: Response) => {
    try {
      const session = await repository.get(ownerOf(response), request.params.id);
      if (!session) {
        response.status(404).json({ error: 'Interview session not found' });
        return;
      }
      response.json({ session });
    } catch (error) {
      sendError(response, error);
    }
  });

  router.put('/:id', async (request: Request, response: Response) => {
    try {
      validateInterviewSession(request.body);
      if (request.body.id !== request.params.id) {
        throw new SessionValidationError('Session id must match the URL');
      }
      response.json({ session: await repository.update(ownerOf(response), request.params.id, request.body) });
    } catch (error) {
      sendError(response, error);
    }
  });

  return router;
}
