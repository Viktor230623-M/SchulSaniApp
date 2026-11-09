import type { NextFunction, Request, RequestHandler, Response } from "express";
import { z } from "@workspace/api-zod";
import { log } from "../lib/logger";

const CHAT_VALIDATION_FIELDS = new Set([
  "clientMessageId", "contentEncrypted", "cursor", "keyVersion", "memberIds", "messageIds",
  "muted", "title", "userId", "wrappedKey", "wrappedKeys",
]);
const SAFE_QUERY_KEY = /^[A-Za-z][A-Za-z0-9_$.-]{0,31}(?:\[\])?$/;
const TOKEN_SHAPED_QUERY_KEY = /^(?:[A-Za-z0-9_-]+\.){2}[A-Za-z0-9_-]+$|^(?:sk|pk|rk|ghp|gho|github_pat|xox|eyJ)[_-]/i;
const SENSITIVE_QUERY_KEY = /(token|secret|password|credential|authorization|api[_-]?key)/i;

function isSafeChatQueryKey(key: string): boolean {
  return SAFE_QUERY_KEY.test(key) && !TOKEN_SHAPED_QUERY_KEY.test(key) && !SENSITIVE_QUERY_KEY.test(key);
}

export function logChatValidationFailure(req: Request, res: Response, error: z.ZodError): void {
  if (!req.baseUrl.startsWith("/api/chat")) return;

  const fields = [...new Set(error.issues.flatMap((issue) => {
    if (issue.path.length === 0) return [];
    const normalized = issue.path.map((segment) => typeof segment === "number" ? "[*]" : String(segment));
    return normalized.every((segment) => segment === "[*]" || CHAT_VALIDATION_FIELDS.has(segment))
      ? [normalized.join(".")]
      : ["unknown"];
  }))].slice(0, 8);
  const issueCodes = [...new Set(error.issues.map((issue) => issue.code))].slice(0, 8);
  const unknownQueryKeys = req.method === "GET"
    ? [...new Set(error.issues.flatMap((issue) => issue.code === "unrecognized_keys" && "keys" in issue
      ? issue.keys.filter(isSafeChatQueryKey)
      : []))].slice(0, 8)
    : [];
  const route = typeof req.route?.path === "string" ? req.route.path : "<unmatched>";

  log("warn", "chat request validation failed", {
    requestId: res.locals.requestId,
    method: req.method,
    route,
    status: 400,
    issueCount: error.issues.length,
    fields,
    issueCodes,
    unknownQueryKeys,
  });
}

export interface ValidationSchemas {
  body?: z.ZodTypeAny;
  query?: z.ZodTypeAny;
  params?: z.ZodTypeAny;
}

/**
 * Validiert req.body/query/params gegen Zod-Schemas und schreibt die
 * bereinigten Werte zurueck. Fehler werden als strukturierte 400-Antwort
 * zurueckgegeben statt als Exception geworfen. safeParse-Semantik: nur die
 * Zod-Probleme landen hier, alles andere geht unveraendert an den Error-Handler.
 */
export function validate(schemas: ValidationSchemas): RequestHandler {
  return (req: Request, res: Response, next: NextFunction): void => {
    try {
      if (schemas.body) req.body = schemas.body.parse(req.body);
      if (schemas.query) (req as { query: unknown }).query = schemas.query.parse(req.query);
      if (schemas.params) (req as { params: unknown }).params = schemas.params.parse(req.params);
      next();
    } catch (err) {
      if (err instanceof z.ZodError) {
        logChatValidationFailure(req, res, err);
        res.status(400).json({
          error: "Validation failed",
          details: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
        });
        return;
      }
      next(err);
    }
  };
}
