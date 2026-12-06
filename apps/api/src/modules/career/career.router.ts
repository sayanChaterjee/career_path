import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { GapQuery, NextRolesQuery, PathQuery, PersonalPathQuery } from "@careerpath/contracts";
import { AppError } from "../../lib/errors";
import { ownerHashOf } from "../../lib/owner";
import type { ResumeRepository } from "../resumes/resumes.repository";
import type { CareerService } from "./career.service";

const Slug = z.string().regex(/^[a-z0-9-]{1,80}$/);
const Id = z.uuid();

export function rolesRouter(career: CareerService): Router {
  const router = Router();

  router.get("/roles", async (_req, res) => {
    res.set("cache-control", "public, max-age=300");
    res.json(await career.roles());
  });

  router.get("/roles/:slug", async (req, res) => {
    const slug = Slug.safeParse(req.params.slug);
    if (!slug.success) throw new AppError(404, "role_not_found", "Role not found");
    res.set("cache-control", "public, max-age=300");
    res.json(await career.role(slug.data));
  });

  router.get("/paths", async (req, res) => {
    const q = PathQuery.parse(req.query);
    res.json(await career.paths(q.from, q.to));
  });

  return router;
}

export function resumeCareerRouter(career: CareerService, repo: ResumeRepository): Router {
  const router = Router();

  async function profile(req: Request, res: Response) {
    const id = Id.safeParse(req.params.id);
    if (!id.success) throw new AppError(404, "not_found", "Resume not found");
    const row = await repo.statusForOwner(id.data, ownerHashOf(res));
    if (!row) throw new AppError(404, "not_found", "Resume not found");
    if (row.status !== "succeeded") {
      throw new AppError(409, "resume_not_ready", `Resume is ${row.status}, not processed yet`);
    }
    return career.profileForResume(id.data);
  }

  router.get("/:id/current-role", async (req, res) => {
    res.json(await career.currentRole(await profile(req, res)));
  });

  router.get("/:id/fit", async (req, res) => {
    res.json(await career.fit(await profile(req, res)));
  });

  router.get("/:id/gap", async (req, res) => {
    const q = GapQuery.parse(req.query);
    res.json(await career.gap(await profile(req, res), q.role));
  });

  router.get("/:id/next-roles", async (req, res) => {
    const q = NextRolesQuery.parse(req.query);
    res.json(await career.nextRoles(await profile(req, res), q.from));
  });

  router.get("/:id/paths", async (req, res) => {
    const q = PersonalPathQuery.parse(req.query);
    res.json(await career.paths(q.from, q.to, await profile(req, res)));
  });

  return router;
}
