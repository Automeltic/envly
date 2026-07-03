import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import jwt from 'jsonwebtoken';
import { v4 as uuidv4 } from 'uuid';
import {
  initDatabase,
  createProject,
  getProject,
  listProjects,
  deleteProject,
  createEnvironment,
  getEnvironment,
  listEnvironments,
  createVariable,
  getVariable,
  listVariables,
  updateVariable,
  getVariableByKey,
  createRegexRule,
  listRegexRules,
} from '../lib/database';
import { unlockVault, lockVault, storeSecret, retrieveSecret } from '../lib/vault';

const app = express();
const PORT = process.env.ENVLY_API_PORT ? parseInt(process.env.ENVLY_API_PORT, 10) : 3477;
const JWT_SECRET = process.env.JWT_SECRET || 'envly-dev-secret-change-in-production';

app.use(cors());
app.use(express.json());

interface AuthRequest extends Request {
  projectId?: string;
}

function generateToken(projectId: string): string {
  return jwt.sign({ projectId }, JWT_SECRET, { expiresIn: '1h' });
}

function verifyToken(token: string): { projectId: string } | null {
  try {
    return jwt.verify(token, JWT_SECRET) as { projectId: string };
  } catch {
    return null;
  }
}

function authMiddleware(req: AuthRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ success: false, error: 'No token provided' });
    return;
  }

  const token = authHeader.substring(7);
  const decoded = verifyToken(token);

  if (!decoded) {
    res.status(401).json({ success: false, error: 'Invalid or expired token' });
    return;
  }

  req.projectId = decoded.projectId;
  next();
}

function asyncHandler(fn: (req: Request, res: Response) => Promise<void>) {
  return (req: Request, res: Response, next: NextFunction) => {
    fn(req, res).catch(next);
  };
}

app.post('/api/v1/vault/unlock', asyncHandler(async (req: Request, res: Response) => {
  const { passphrase } = req.body;

  if (!passphrase) {
    res.status(400).json({ success: false, error: 'Passphrase required' });
    return;
  }

  const success = unlockVault(passphrase);

  if (!success) {
    res.status(401).json({ success: false, error: 'Invalid passphrase' });
    return;
  }

  const token = generateToken('vault');
  res.json({ success: true, token, expiresIn: 3600 });
}));

app.post('/api/v1/vault/lock', authMiddleware, asyncHandler(async (_req: AuthRequest, res: Response) => {
  lockVault();
  res.status(204).send();
}));

app.get('/api/v1/projects', authMiddleware, asyncHandler(async (req: AuthRequest, res: Response) => {
  await initDatabase();
  const projects = listProjects();
  res.json({ success: true, data: projects });
}));

app.post('/api/v1/projects', asyncHandler(async (req: Request, res: Response) => {
  await initDatabase();
  const { name, rootPath } = req.body;

  if (!name || !rootPath) {
    res.status(400).json({ success: false, error: 'Name and rootPath are required' });
    return;
  }

  const existing = listProjects().find((p) => p.rootPath === rootPath);
  if (existing) {
    res.status(409).json({ success: false, error: 'Project already exists' });
    return;
  }

  const id = uuidv4();
  const project = createProject(id, name, rootPath);

  res.status(201).json({ success: true, data: project });
}));

app.get('/api/v1/projects/:id', authMiddleware, asyncHandler(async (req: AuthRequest, res: Response) => {
  await initDatabase();
  const project = getProject(req.params.id);

  if (!project) {
    res.status(404).json({ success: false, error: 'Project not found' });
    return;
  }

  res.json({ success: true, data: project });
}));

app.delete('/api/v1/projects/:id', authMiddleware, asyncHandler(async (req: AuthRequest, res: Response) => {
  await initDatabase();
  const project = getProject(req.params.id);

  if (!project) {
    res.status(404).json({ success: false, error: 'Project not found' });
    return;
  }

  deleteProject(req.params.id);
  res.status(204).send();
}));

app.get('/api/v1/projects/:id/environments', authMiddleware, asyncHandler(async (req: AuthRequest, res: Response) => {
  await initDatabase();
  const project = getProject(req.params.id);

  if (!project) {
    res.status(404).json({ success: false, error: 'Project not found' });
    return;
  }

  const environments = listEnvironments(req.params.id);
  res.json({ success: true, data: environments });
}));

app.post('/api/v1/projects/:id/environments', authMiddleware, asyncHandler(async (req: AuthRequest, res: Response) => {
  await initDatabase();
  const project = getProject(req.params.id);

  if (!project) {
    res.status(404).json({ success: false, error: 'Project not found' });
    return;
  }

  const { name, isDefault } = req.body;

  if (!name) {
    res.status(400).json({ success: false, error: 'Name is required' });
    return;
  }

  const id = uuidv4();
  const environment = createEnvironment(id, req.params.id, name, isDefault);

  res.status(201).json({ success: true, data: environment });
}));

app.get('/api/v1/projects/:id/environments/:envId/variables', authMiddleware, asyncHandler(async (req: AuthRequest, res: Response) => {
  await initDatabase();
  const environment = getEnvironment(req.params.envId);

  if (!environment) {
    res.status(404).json({ success: false, error: 'Environment not found' });
    return;
  }

  const variables = listVariables(req.params.envId);

  const maskedVariables = variables.map((v) => ({
    ...v,
    value: v.isSecret ? '********' : v.value,
  }));

  res.json({ success: true, data: maskedVariables });
}));

app.post('/api/v1/projects/:id/environments/:envId/variables', authMiddleware, asyncHandler(async (req: AuthRequest, res: Response) => {
  await initDatabase();
  const environment = getEnvironment(req.params.envId);

  if (!environment) {
    res.status(404).json({ success: false, error: 'Environment not found' });
    return;
  }

  const { key, value, isSecret, regexRuleId } = req.body;

  if (!key) {
    res.status(400).json({ success: false, error: 'Key is required' });
    return;
  }

  const existing = getVariableByKey(req.params.envId, key);
  if (existing) {
    res.status(409).json({ success: false, error: 'Variable already exists' });
    return;
  }

  const id = uuidv4();
  const variable = createVariable(id, req.params.envId, key, value, {
    isSecret,
    source: 'user',
    regexRuleId,
  });

  res.status(201).json({ success: true, data: variable });
}));

app.put('/api/v1/projects/:id/environments/:envId/variables/:varId', authMiddleware, asyncHandler(async (req: AuthRequest, res: Response) => {
  await initDatabase();
  const variable = getVariable(req.params.varId);

  if (!variable) {
    res.status(404).json({ success: false, error: 'Variable not found' });
    return;
  }

  const { value } = req.body;

  updateVariable(req.params.varId, value);

  const updated = getVariable(req.params.varId);
  res.json({ success: true, data: updated });
}));

app.get('/api/v1/projects/:id/regex-rules', authMiddleware, asyncHandler(async (req: AuthRequest, res: Response) => {
  await initDatabase();
  const project = getProject(req.params.id);

  if (!project) {
    res.status(404).json({ success: false, error: 'Project not found' });
    return;
  }

  const rules = listRegexRules(req.params.id);
  res.json({ success: true, data: rules });
}));

app.post('/api/v1/projects/:id/regex-rules', authMiddleware, asyncHandler(async (req: AuthRequest, res: Response) => {
  await initDatabase();
  const project = getProject(req.params.id);

  if (!project) {
    res.status(404).json({ success: false, error: 'Project not found' });
    return;
  }

  const { name, pattern, description } = req.body;

  if (!name || !pattern) {
    res.status(400).json({ success: false, error: 'Name and pattern are required' });
    return;
  }

  try {
    new RegExp(pattern);
  } catch {
    res.status(400).json({ success: false, error: 'Invalid regex pattern' });
    return;
  }

  const id = uuidv4();
  const rule = createRegexRule(id, req.params.id, name, pattern, description);

  res.status(201).json({ success: true, data: rule });
}));

app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error('API Error:', err);
  res.status(500).json({ success: false, error: err.message });
});

export function startApiServer(): void {
  initDatabase().then(() => {
    app.listen(PORT, () => {
      console.log(`Envly API server running on port ${PORT}`);
    });
  }).catch((err) => {
    console.error('Failed to initialize database:', err);
    process.exit(1);
  });
}

export { app };
