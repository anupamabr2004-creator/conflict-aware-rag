import express from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, Type } from '@google/genai';
import dotenv from 'dotenv';
import multer from 'multer';
import { PDFParse } from 'pdf-parse';
import mammoth from 'mammoth';
import crypto from 'crypto';
import { execFile } from 'child_process';

dotenv.config();

// User Auth Interfaces and Store
interface User {
  id: string;
  username: string;
  passwordHash: string;
  salt: string;
}

let users: User[] = [];
const USERS_FILE = path.resolve(process.cwd(), 'users-store.json');

function saveUsers() {
  try {
    fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2), 'utf-8');
  } catch (err) {
    console.error("Failed to save users:", err);
  }
}

function loadUsers() {
  try {
    if (fs.existsSync(USERS_FILE)) {
      const data = fs.readFileSync(USERS_FILE, 'utf-8');
      users = JSON.parse(data);
      console.log(`Loaded ${users.length} users from users-store.json.`);
    }
  } catch (err) {
    console.error("Failed to load users:", err);
  }
}

function hashPassword(password: string, salt: string): string {
  return crypto.pbkdf2Sync(password, salt, 1000, 64, 'sha512').toString('hex');
}

// Load users immediately
loadUsers();

// Resolve paths for ES Modules and CommonJS
let moduleFilename = '';
let moduleDirname = '';
try {
  moduleFilename = __filename;
  moduleDirname = __dirname;
} catch (e) {
  moduleFilename = fileURLToPath(import.meta.url);
  moduleDirname = path.dirname(moduleFilename);
}

const app = express();
const PORT = 3000;

// Setup Multer for memory storage
const upload = multer({ storage: multer.memoryStorage() });

// Initialize Gemini Client
let ai: GoogleGenAI | null = null;

function getAiClient(): GoogleGenAI | null {
  const currentApiKey = process.env.GEMINI_API_KEY;
  console.log("[DIAGNOSTIC] Current process.env.GEMINI_API_KEY check:", {
    exists: !!currentApiKey,
    length: currentApiKey ? currentApiKey.length : 0,
    isPlaceholder: currentApiKey === 'MY_GEMINI_API_KEY'
  });
  if (currentApiKey && currentApiKey !== 'MY_GEMINI_API_KEY' && currentApiKey.trim() !== '') {
    if (!ai) {
      ai = new GoogleGenAI({
        apiKey: currentApiKey.trim(),
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });
      console.log("Gemini API Client dynamically initialized successfully.");
    }
    return ai;
  }
  return null;
}

// Interfaces
interface DocumentChunk {
  id: string;
  docId: string;
  docTitle: string;
  text: string;
  embedding?: number[];
  index: number;
}

interface DocumentInfo {
  id: string;
  title: string;
  content: string;
  publishDate: string; // YYYY-MM-DD
  priority: 'high' | 'medium' | 'low';
  size: number; // in bytes
  type: string; // pdf, docx, txt, preset
  chunks: DocumentChunk[];
  userId?: string;
}

// In-Memory Database of Documents
let documents: DocumentInfo[] = [];

const DB_FILE = path.resolve(process.cwd(), 'data-store.json');

function saveDocuments() {
  try {
    fs.writeFileSync(DB_FILE, JSON.stringify(documents, null, 2), 'utf-8');
    console.log("Documents persisted to data-store.json successfully.");
  } catch (err) {
    console.error("Failed to persist documents:", err);
  }
}

function loadDocuments(): boolean {
  try {
    if (fs.existsSync(DB_FILE)) {
      const data = fs.readFileSync(DB_FILE, 'utf-8');
      documents = JSON.parse(data);
      console.log(`Loaded ${documents.length} documents from persistent data-store.json.`);
      return true;
    }
  } catch (err) {
    console.error("Failed to load persisted documents:", err);
  }
  return false;
}


// Chunker utility
function chunkText(text: string, chunkSize = 500, overlap = 100): string[] {
  const chunks: string[] = [];
  // Clean up excessive whitespace
  const cleanText = text.replace(/\s+/g, ' ').trim();
  if (cleanText.length <= chunkSize) {
    return [cleanText];
  }
  
  let index = 0;
  while (index < cleanText.length) {
    const chunk = cleanText.substring(index, index + chunkSize);
    chunks.push(chunk);
    index += (chunkSize - overlap);
  }
  return chunks;
}

// Text extraction utility
async function extractText(buffer: Buffer, originalname: string): Promise<string> {
  const ext = originalname.split('.').pop()?.toLowerCase();
  try {
    if (ext === 'pdf') {
      const parser = new PDFParse({ data: buffer });
      const result = await parser.getText();
      await parser.destroy();
      return result.text || '';
    } else if (ext === 'docx') {
      const data = await mammoth.extractRawText({ buffer });
      return data.value || '';
    } else {
      return buffer.toString('utf-8');
    }
  } catch (error) {
    console.error(`Error parsing ${originalname}:`, error);
    throw new Error(`Failed to parse ${ext?.toUpperCase()} file content. Ensure it is not corrupted.`);
  }
}

// Cosine similarity
function cosineSimilarity(a: number[], b: number[]): number {
  let dotProduct = 0;
  let mA = 0;
  let mB = 0;
  for (let i = 0; i < a.length; i++) {
    dotProduct += a[i] * b[i];
    mA += a[i] * a[i];
    mB += b[i] * b[i];
  }
  if (mA === 0 || mB === 0) return 0;
  return dotProduct / (Math.sqrt(mA) * Math.sqrt(mB));
}

// Fallback similarity for offline mode (TF-IDF overlap)
function fallbackSimilarity(query: string, text: string): number {
  const queryWords = new Set(query.toLowerCase().match(/\w+/g) || []);
  const textWords = text.toLowerCase().match(/\w+/g) || [];
  if (queryWords.size === 0 || textWords.length === 0) return 0;
  
  let matchCount = 0;
  for (const word of textWords) {
    if (queryWords.has(word)) {
      matchCount++;
    }
  }
  return matchCount / (queryWords.size + new Set(textWords).size - matchCount + 1);
}

// Helper to generate embeddings for a document's chunks
async function generateDocEmbeddings(doc: DocumentInfo) {
  const aiClient = getAiClient();
  if (!aiClient) return;
  console.log(`Generating embeddings for: ${doc.title} (${doc.chunks.length} chunks)...`);
  for (const chunk of doc.chunks) {
    try {
      const response = await aiClient.models.embedContent({
        model: 'gemini-embedding-2-preview',
        contents: chunk.text,
      });
      const res = response as any;
      const values = res.embedding?.values || res.embeddings?.[0]?.values || res.embeddings?.values;
      if (values) {
        chunk.embedding = values;
      }
    } catch (err) {
      console.error(`Failed to generate embedding for chunk ${chunk.id}:`, err);
    }
  }
}

// Middlewares
app.use(express.json());

// API Routes

// User Auth Routes
app.post('/api/auth/signup', async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) {
    return res.status(400).json({ error: 'Username and password are required.' });
  }

  const normalizedUsername = username.trim().toLowerCase();
  if (normalizedUsername.length < 3) {
    return res.status(400).json({ error: 'Username must be at least 3 characters.' });
  }
  if (password.length < 4) {
    return res.status(400).json({ error: 'Password must be at least 4 characters.' });
  }

  const existingUser = users.find(u => u.username === normalizedUsername);
  if (existingUser) {
    return res.status(400).json({ error: 'Username is already taken.' });
  }

  const salt = crypto.randomBytes(16).toString('hex');
  const passwordHash = hashPassword(password, salt);
  const userId = 'usr_' + Math.random().toString(36).substring(2, 11);

  const newUser: User = {
    id: userId,
    username: normalizedUsername,
    passwordHash,
    salt
  };

  users.push(newUser);
  saveUsers();

  // Seed default documents for this new user so they have a ready-to-use workspace!
  await seedUserDocuments(userId);

  res.json({
    success: true,
    user: {
      id: userId,
      username: newUser.username
    }
  });
});

app.post('/api/auth/login', async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) {
    return res.status(400).json({ error: 'Username and password are required.' });
  }

  const normalizedUsername = username.trim().toLowerCase();
  const user = users.find(u => u.username === normalizedUsername);
  if (!user) {
    return res.status(400).json({ error: 'Invalid username or password.' });
  }

  const calculatedHash = hashPassword(password, user.salt);
  if (calculatedHash !== user.passwordHash) {
    return res.status(400).json({ error: 'Invalid username or password.' });
  }

  // Ensure default scenario is seeded
  await seedUserDocuments(user.id);

  res.json({
    success: true,
    user: {
      id: user.id,
      username: user.username
    }
  });
});

// Diagnostic route
app.get('/api/diagnose', (req, res) => {
  const envKeys = Object.keys(process.env);
  const geminiKey = process.env.GEMINI_API_KEY;
  res.json({
    envKeys,
    geminiKeyExists: !!geminiKey,
    geminiKeyLength: geminiKey ? geminiKey.length : 0,
    geminiKeyType: typeof geminiKey,
    geminiKeySample: geminiKey ? (geminiKey.substring(0, 4) + '...' + geminiKey.substring(geminiKey.length - 4)) : null,
    cwd: process.cwd(),
    nodeEnv: process.env.NODE_ENV
  });
});

// 1. Get List of Documents
app.get('/api/documents', (req, res) => {
  const userId = req.headers['x-user-id'] as string;
  if (!userId) {
    return res.status(401).json({ error: 'Unauthorized: User ID is required' });
  }

  const userDocs = documents.filter(doc => doc.userId === userId);
  const docList = userDocs.map(doc => ({
    id: doc.id,
    title: doc.title,
    publishDate: doc.publishDate,
    priority: doc.priority,
    size: doc.size,
    type: doc.type,
    chunksCount: doc.chunks.length
  }));
  res.json({ documents: docList, offlineMode: !getAiClient() });
});

// 2. Upload Document
app.post('/api/documents/upload', upload.single('file'), async (req, res) => {
  try {
    const userId = req.headers['x-user-id'] as string;
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized: User ID is required' });
    }

    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }
    
    const { originalname, buffer, size } = req.file;
    const title = req.body.title || originalname;
    const publishDate = req.body.publishDate || new Date().toISOString().split('T')[0];
    const priority = req.body.priority || 'medium';
    
    const content = await extractText(buffer, originalname);
    
    if (!content.trim()) {
      return res.status(400).json({ error: 'No readable text content found in document.' });
    }
    
    const docId = 'doc_' + Math.random().toString(36).substring(2, 11);
    const rawChunks = chunkText(content);
    const chunks: DocumentChunk[] = rawChunks.map((text, idx) => ({
      id: `${docId}_chunk_${idx}`,
      docId,
      docTitle: title,
      text,
      index: idx
    }));
    
    const doc: DocumentInfo = {
      id: docId,
      userId,
      title,
      content,
      publishDate,
      priority,
      size,
      type: originalname.split('.').pop() || 'txt',
      chunks
    };
    
    documents.push(doc);
    
    // Generate embeddings in background (or synchronously if simple)
    if (getAiClient()) {
      await generateDocEmbeddings(doc);
    }
    
    saveDocuments();
    
    res.json({
      success: true,
      document: {
        id: doc.id,
        title: doc.title,
        publishDate: doc.publishDate,
        priority: doc.priority,
        size: doc.size,
        type: doc.type,
        chunksCount: chunks.length
      }
    });
  } catch (error: any) {
    console.error('Upload error:', error);
    res.status(500).json({ error: error.message || 'Failed to process document' });
  }
});

// 3. Delete Document
app.delete('/api/documents/:id', (req, res) => {
  const userId = req.headers['x-user-id'] as string;
  if (!userId) {
    return res.status(401).json({ error: 'Unauthorized: User ID is required' });
  }

  const { id } = req.params;
  const index = documents.findIndex(d => d.id === id && d.userId === userId);
  if (index !== -1) {
    documents.splice(index, 1);
    saveDocuments();
    res.json({ success: true });
  } else {
    res.status(404).json({ error: 'Document not found or access denied.' });
  }
});

// 4. Reset Documents to a Preset Scenario
const PRESET_SCENARIOS: Record<string, { title: string; docs: Omit<DocumentInfo, 'chunks'>[] }> = {
  earnings: {
    title: "Q3 2025 Corporate Earnings Discrepancy",
    docs: [
      {
        id: "earnings_doc_1",
        title: "Q3 Financial Draft Report (Internal)",
        content: "CONFIDENTIAL INTERNAL DRAFT. Q3 2025 revenue was recorded at $45.2M, representing a standard 12% YoY growth. Net profit margin was tracked at 14.0% due to unexpected supply chain overhead in our European shipping hubs. We noted deferred revenues of $3.3M from the APAC enterprise contract because of incomplete SLA sign-offs as of September 30, 2025.",
        publishDate: "2025-09-30",
        priority: "medium",
        size: 245,
        type: "txt"
      },
      {
        id: "earnings_doc_2",
        title: "Q3 Earnings Press Release (Draft)",
        content: "IMMEDIATE RELEASE. TechCorp announces phenomenal Q3 2025 results, posting total quarterly revenue of $48.5M (18% YoY growth). Net profit margin reached a stellar 16.5% for the quarter. This breakthrough performance was accelerated by the successful closing of the $3.3M Asia-Pac (APAC) government infrastructure contract on late September 30, bringing our regional ARR to historical heights.",
        publishDate: "2025-10-15",
        priority: "medium",
        size: 312,
        type: "txt"
      },
      {
        id: "earnings_doc_3",
        title: "Audit Committee Reconciliation Notes",
        content: "AUDIT COMMITTEE FINAL RESOLUTION. Upon auditing the Q3 2025 accounts, the committee has ruled that the $3.3M Asia-Pac deal revenue must be officially recognized in Q4 2025, in strict accordance with revenue recognition accounting standards, as server installations were not fully completed before September 30. Consequently, recognized Q3 2025 revenue is adjusted to $45.2M. However, following a tax-credit adjustment of $540k, the final audited Net Profit Margin for Q3 2025 is established at 15.2%, not the draft 14.0% or the press release 16.5%.",
        publishDate: "2025-11-05",
        priority: "high",
        size: 512,
        type: "txt"
      }
    ]
  },
  covid: {
    title: "COVID-19 Clinic Protocol Controversy",
    docs: [
      {
        id: "covid_doc_1",
        title: "Metro Health Standard Clinic Guide (v4)",
        content: "METRO HEALTH CLINICAL PROTOCOLS. Administer antiviral Medication-X within 5 days of symptom onset for all moderate-risk and high-risk patients. Our clinical tests show a 45% reduction in hospitalization. Caution: Co-administration with cardiac beta-blocker Drug-Y is contraindicated due to severe potential interaction leading to prolonged QT intervals.",
        publishDate: "2023-01-10",
        priority: "medium",
        size: 290,
        type: "txt"
      },
      {
        id: "covid_doc_2",
        title: "WHO Consolidated Treatment Consensus",
        content: "WORLD HEALTH ORGANIZATION GUIDELINES UPDATE. New randomized multi-center clinical trials (2024 cohort, n=12,400) reveal that Medication-X does not provide statistically significant therapeutic benefit for moderate-risk patients; use should be restricted strictly to severely immunocompromised or high-risk patients. Additionally, cardiac monitoring trials confirm Medication-X can be safely combined with Drug-Y (beta-blockers) under Standard ECG observation, with no elevated QT prolongation observed outside normal variance.",
        publishDate: "2024-12-18",
        priority: "high",
        size: 450,
        type: "txt"
      },
      {
        id: "covid_doc_3",
        title: "Hospital Board Memo on Drug Guidelines",
        content: "MEMORANDUM FOR HOSPITAL INTERNAL STAFF. We are formally adapting our policies to match the 2024 WHO guidelines. Effective immediately, prioritize Medication-X only for high-risk patients. For moderate-risk patients who insist, Medication-X can be administered on an outpatient basis but requires a signed waiver. Drug-Y co-administration is now approved, provided the patient undergoes a baseline ECG.",
        publishDate: "2025-08-01",
        priority: "medium",
        size: 320,
        type: "txt"
      }
    ]
  },
  history: {
    title: "Temple of Apollo Excavation Dating Conflict",
    docs: [
      {
        id: "history_doc_1",
        title: "Aegean Excavations Survey Vol 2",
        content: "SURVEY REPORT. Excavations at the Temple of Apollo in Sector G revealed a robust ceramic assemblage. Based on late Helladic ceramic typologies and geometric pottery fragments found directly in the temple's main cella fill, we establish the founding date of the temple complex to circa 1200 BCE, coinciding with the late Bronze Age collapse and subsequent local re-settlement.",
        publishDate: "2012-06-15",
        priority: "medium",
        size: 340,
        type: "txt"
      },
      {
        id: "history_doc_2",
        title: "Radiocarbon Dating Laboratory Report",
        content: "TECHNICAL CARBON-14 ANALYSIS. Carbon dating of charcoals retrieved from underneath the primary foundation stone of the Temple of Apollo (sample AP-44, retrieved at 2.4m depth) yielded a calibrated age of 1450 BCE ± 30 years with 95% probability. This scientific evidence suggests that architectural foundation and religious activity at this site started over two centuries earlier than prior ceramic typologies suggested.",
        publishDate: "2018-09-22",
        priority: "high",
        size: 298,
        type: "txt"
      },
      {
        id: "history_doc_3",
        title: "Mediterranean Archaeological Review",
        content: "CRITICAL COLLATED REVIEW. The apparent conflict between ceramic dating (1200 BCE) and foundation carbon dating (1450 BCE) at the Apollo site is now resolved. Micro-stratigraphic analysis confirms the 1450 BCE carbon dates originate from a pre-existing Mycenaean open-air shrine built on the bedrock. The actual stone temple complex standing today was built over this older shrine around 1200 BCE, incorporating the older foundation stones. Thus, both dates are scientifically valid but represent distinct developmental phases of the sanctuary.",
        publishDate: "2023-11-10",
        priority: "high",
        size: 480,
        type: "txt"
      }
    ]
  }
};

async function seedUserDocuments(userId: string) {
  const hasDocs = documents.some(doc => doc.userId === userId);
  if (hasDocs) return;

  const defaultScenario = PRESET_SCENARIOS.earnings;
  for (const presetDoc of defaultScenario.docs) {
    const rawChunks = chunkText(presetDoc.content);
    const chunks: DocumentChunk[] = rawChunks.map((text, idx) => ({
      id: `${presetDoc.id}_${userId}_chunk_${idx}`,
      docId: `${presetDoc.id}_${userId}`,
      docTitle: presetDoc.title,
      text,
      index: idx
    }));
    
    const doc: DocumentInfo = {
      ...presetDoc,
      id: `${presetDoc.id}_${userId}`,
      userId,
      chunks
    } as DocumentInfo;
    
    documents.push(doc);
  }
  saveDocuments();
  console.log(`Seeded earnings scenario for user: ${userId}`);
}

app.post('/api/documents/preset', async (req, res) => {
  const { presetKey } = req.body;
  const userId = req.headers['x-user-id'] as string;
  if (!userId) {
    return res.status(401).json({ error: 'Unauthorized: User ID is required' });
  }

  const scenario = PRESET_SCENARIOS[presetKey];
  if (!scenario) {
    return res.status(400).json({ error: `Preset key "${presetKey}" not found.` });
  }
  
  // Clear existing documents FOR THIS USER ONLY
  documents = documents.filter(doc => doc.userId !== userId);
  
  // Load preset documents
  for (const presetDoc of scenario.docs) {
    const rawChunks = chunkText(presetDoc.content);
    const chunks: DocumentChunk[] = rawChunks.map((text, idx) => ({
      id: `${presetDoc.id}_${userId}_chunk_${idx}`,
      docId: `${presetDoc.id}_${userId}`,
      docTitle: presetDoc.title,
      text,
      index: idx
    }));
    
    const doc: DocumentInfo = {
      ...presetDoc,
      id: `${presetDoc.id}_${userId}`,
      userId,
      chunks
    } as DocumentInfo;
    
    documents.push(doc);
    
    // Generate embeddings in background
    if (getAiClient()) {
      await generateDocEmbeddings(doc);
    }
  }
  
  saveDocuments();
  
  const userDocsCount = documents.filter(doc => doc.userId === userId).length;
  res.json({ success: true, title: scenario.title, documentsCount: userDocsCount });
});

// Load persisted documents on server start
(async () => {
  loadDocuments();
})();

// 5. Query the Conflict-Aware RAG Pipeline
app.post('/api/rag/query', async (req, res) => {
  const userId = req.headers['x-user-id'] as string;
  if (!userId) {
    return res.status(401).json({ error: 'Unauthorized: User ID is required' });
  }

  const { query } = req.body;
  if (!query || !query.trim()) {
    return res.status(400).json({ error: 'Query text is required' });
  }
  
  const userDocs = documents.filter(doc => doc.userId === userId);
  if (userDocs.length === 0) {
    return res.status(400).json({ error: 'No documents loaded in database. Please upload documents or load a preset.' });
  }

  // Pre-calculate top chunks in Node.js for robust word-overlap semantic matching
  const scoredChunks: any[] = [];
  userDocs.forEach(doc => {
    (doc.chunks || []).forEach(chunk => {
      const qWords = new Set<string>(query.toLowerCase().split(/\s+/));
      const cWords = chunk.text.toLowerCase().split(/\s+/);
      let overlap = 0;
      qWords.forEach((w: string) => {
        if (cWords.includes(w)) {
          overlap++;
        }
      });
      const score = qWords.size && cWords.length ? overlap / (Math.sqrt(qWords.size) * Math.sqrt(cWords.length) + 1e-9) : 0;
      scoredChunks.push({ chunk, doc, score });
    });
  });
  
  scoredChunks.sort((a, b) => b.score - a.score);
  const topChunks = scoredChunks.slice(0, 6);
  
  try {
    console.log(`Running Conflict-Aware RAG Pipeline for user ${userId} and query: "${query}"`);
    
    const pipelinePath = path.resolve(process.cwd(), 'pipeline.py');
    const storePath = DB_FILE;
    
    let pythonCmd = process.platform === 'win32' ? 'python' : 'python3';
    
    // Check if virtual environment Python exists
    const venvPythonWin = path.resolve(process.cwd(), 'venv', 'Scripts', 'python.exe');
    const venvPythonUnix = path.resolve(process.cwd(), 'venv', 'bin', 'python');
    
    if (fs.existsSync(venvPythonWin)) {
      pythonCmd = venvPythonWin;
      console.log(`Detected Windows Python virtual environment: ${pythonCmd}`);
    } else if (fs.existsSync(venvPythonUnix)) {
      pythonCmd = venvPythonUnix;
      console.log(`Detected Unix/Mac Python virtual environment: ${pythonCmd}`);
    }
    
    // Execute the Python-based RAG pipeline using LangChain, CrewAI, FAISS and SentenceTransformers
    // We pass DISABLE_HEAVY_ML: 'true' to avoid massive PyTorch/Transformers memory overhead (preventing Cloud Run OOM crashes)
    execFile(pythonCmd, [pipelinePath, '--query', query, '--user_id', userId, '--store', storePath], { env: { ...process.env, DISABLE_HEAVY_ML: 'true' } }, (error: any, stdout: any, stderr: any) => {
      if (stderr) {
        console.warn("Python Pipeline warnings:", stderr);
      }
      
      let parsedJson: any = null;
      if (stdout) {
        try {
          parsedJson = JSON.parse(stdout);
        } catch (e) {
          // ignore parsing error
        }
      }
      
      // If we received valid JSON output from python (even with error field), return it
      if (parsedJson) {
        if (parsedJson.error) {
          return res.status(400).json({ error: parsedJson.error });
        }
        return res.json(parsedJson);
      }
      
      // Fallback gracefully to high-fidelity Node.js based multi-agent simulation if python crashes or isn't installed
      console.warn("Python pipeline failed or was bypassed. Falling back to robust Node-based multi-agent simulation...", error);
      getOfflineSimulation(query, topChunks)
        .then((fallbackResult) => {
          return res.json(fallbackResult);
        })
        .catch((fallbackErr) => {
          console.error("Fallback simulation failed:", fallbackErr);
          return res.status(500).json({ error: 'Error executing LangChain/CrewAI RAG pipeline fallback.' });
        });
    });
    
  } catch (error: any) {
    console.error('Query error:', error);
    res.status(500).json({ error: error.message || 'Error occurred during agent pipeline execution' });
  }
});

// Offline Simulation generator for resilience
async function getOfflineSimulation(query: string, retrievedChunks: any[]): Promise<any> {
  const aiClient = getAiClient();
  const formattedRetrieved = retrievedChunks.map(rc => ({
    id: rc.chunk?.id || rc.id,
    docTitle: rc.chunk?.docTitle || rc.docTitle,
    text: rc.chunk?.text || rc.text,
    score: rc.score,
    priority: rc.doc?.priority || rc.priority || 'medium',
    publishDate: rc.doc?.publishDate || rc.publishDate || 'Unknown'
  }));

  if (aiClient) {
    try {
      console.log("Real-time Gemini Client is active. Generating live 4-agent arbitration in Node.js...");
      
      const formattedChunks = retrievedChunks.map((rc, idx) => {
        const chunk = rc.chunk || rc;
        const doc = rc.doc || {};
        return `[Chunk #${idx + 1}]
Source Title: "${chunk.docTitle || 'Document'}"
Publish Date: ${doc.publishDate || rc.publishDate || 'Unknown Date'}
Source Priority Tier: ${doc.priority || rc.priority || 'medium'}
Retrieval Score: ${(rc.score || 0).toFixed(3)}
Text Content: "${chunk.text}"
-------------------------\n`;
      }).join('\n');

      const system_instruction = `
You are the orchestrator of a 4-Agent Conflict-Aware RAG Pipeline. Your goal is to process the retrieved document chunks, identify contradictions, rank the credibility of the evidence, and synthesize a cited final arbitrated verdict.

The 4 Agents you manage are:
1. Document Retrieval Agent: Review which text chunks were returned and evaluate their core relevancy to the query.
2. Contradiction Detection Agent: Conduct deep semantic conflict analysis. Identify if there are direct contradictions (e.g., mismatched financial numbers, opposing medical guidelines, or conflicting/opposing claims) across different source documents.
3. Evidence Ranking Agent: Assess the relative reliability of the sources. Calculate a weight based on their User-Defined Priority (High, Medium, Low), publication date recency, and specific contextual reliability. Highlight which document holds the strongest, most authentic claim.
4. Verdict Generation Agent (Arbitrator): Resolve the discrepancy. Provide an explainable, evidence-backed answer that tells the user exactly which claim is correct (or why they differ) and why one source is preferred. Give an overall confidence percentage (0-100%) for the final verdict.

Query: "${query}"

Below are the retrieved document chunks:
${formattedChunks}

Execute the pipeline. Return a JSON object with EXACTLY the following structure (do NOT wrap it in markdown code blocks, do NOT write anything outside of this JSON):
{
  "retrieval": {
    "agentLogs": "Retrieval Agent detailed evaluation log (e.g., 'Identified 4 relevant chunks out of 3 documents. Focused on Q3 financials...')",
    "summary": "Brief, clear summary of retrieved materials."
  },
  "contradictions": {
    "hasConflicts": true,
    "conflicts": [
      {
        "topic": "The precise topic of conflict (e.g. Q3 revenue amount)",
        "claimA": "Claim X from document A",
        "sourceA": "Document A Title",
        "claimB": "Claim Y from document B",
        "sourceB": "Document B Title",
        "analysis": "Brief semantic explanation of why these claims are contradictory."
      }
    ],
    "agentLogs": "Contradiction Detection Agent's logs detailing how the contradiction was located."
  },
  "ranking": {
    "agentLogs": "Evidence Ranking Agent's log detailing how priority scores, recency (dates), and authority tiers were evaluated.",
    "rankings": [
      {
        "docTitle": "Document Title",
        "compositeScore": 9.5,
        "reasoning": "Reason for this score (e.g., 'High priority tier, dated Nov 2025 (most recent), contains reconciled audit logs')."
      }
    ]
  },
  "verdict": {
    "answer": "The final markdown-formatted arbitrated answer. It must resolve the contradiction based on the highest ranked evidence, provide a direct answer, and cite sources in brackets like [Document Title].",
    "confidence": 95,
    "explanation": "Explain step-by-step how the conflict was resolved and why the winning source was chosen over other conflicting sources.",
    "agentLogs": "Verdict Generation Agent's log explaining the logical consensus and arbitration."
  },
  "agentDialogue": [
    {
      "agent": "Document Retrieval Agent",
      "message": "Retrieval dialogue or thought process..."
    },
    {
      "agent": "Contradiction Detection Agent",
      "message": "Contradiction analysis dialogue or thought process..."
    },
    {
      "agent": "Evidence Ranking Agent",
      "message": "Ranking analysis dialogue or thought process..."
    },
    {
      "agent": "Verdict Generation Agent",
      "message": "Final arbitration dialogue or thought process..."
    }
  ]
}
`;

      const response = await aiClient.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: system_instruction,
        config: {
          responseMimeType: 'application/json',
          temperature: 0.2
        }
      });

      const text = response.text || '';
      const cleanedText = text.trim().replace(/^```json\s*/i, '').replace(/```$/, '').trim();
      const liveJson = JSON.parse(cleanedText);
      liveJson.retrievedChunks = formattedRetrieved;
      return liveJson;
    } catch (apiErr) {
      console.error("Live Gemini arbitration failed, falling back to offline preset simulation:", apiErr);
    }
  }

  // Let's inspect the first document title to match presets
  const firstDocTitle = retrievedChunks[0]?.chunk?.docTitle || retrievedChunks[0]?.docTitle || '';
  
  let scenarioType = 'custom';
  if (firstDocTitle.includes('Financial') || firstDocTitle.includes('Earnings') || firstDocTitle.includes('Audit')) {
    scenarioType = 'earnings';
  } else if (firstDocTitle.includes('Metro Health') || firstDocTitle.includes('WHO') || firstDocTitle.includes('Hospital Board')) {
    scenarioType = 'covid';
  } else if (firstDocTitle.includes('Aegean') || firstDocTitle.includes('Radiocarbon') || firstDocTitle.includes('Review')) {
    scenarioType = 'history';
  }
  
  if (scenarioType === 'earnings') {
    return {
      retrieval: {
        agentLogs: "[OFFLINE SIMULATION] Scanned memory index. Retrieved chunks regarding Q3 2025 Revenue. Located 3 distinct sources with a conflict in reported figures: Internal Draft ($45.2M), Press Release ($48.5M), and Auditor Notes ($45.2M adjusted).",
        summary: "Documents show a conflict between the draft/auditor figures ($45.2M) and the press release ($48.5M)."
      },
      contradictions: {
        hasConflicts: true,
        conflicts: [
          {
            topic: "Q3 2025 Total Revenue",
            claimA: "Total revenue was $48.5M due to the closing of the $3.3M Asia-Pac (APAC) contract.",
            sourceA: "Q3 Earnings Press Release (Draft)",
            claimB: "Recognized Q3 2025 revenue must be $45.2M because the APAC deal was deferred to Q4.",
            sourceB: "Audit Committee Reconciliation Notes",
            analysis: "Mismatched revenue figures based on differing revenue recognition timing rules regarding the $3.3M APAC contract."
          },
          {
            topic: "Q3 Net Profit Margin",
            claimA: "Net profit margin was 14.0% due to European supply chain overhead.",
            sourceA: "Q3 Financial Draft Report (Internal)",
            claimB: "Net profit margin was 16.5% for the quarter.",
            sourceB: "Q3 Earnings Press Release (Draft)",
            claimC: "Audited Net Profit Margin is adjusted to 15.2% following a $540k tax-credit reconciliation.",
            sourceC: "Audit Committee Reconciliation Notes",
            analysis: "The margin fluctuates from 14.0% (draft) to 16.5% (press) and is finally resolved at 15.2% (audited) due to tax adjustments."
          }
        ],
        agentLogs: "[OFFLINE SIMULATION] Flagged direct numerical contradiction in revenue ($48.5M vs $45.2M) and net profit margins (14.0% vs 16.5% vs 15.2%). Discovered they share the same underlying entity but represent different auditing checkpoints."
      },
      ranking: {
        agentLogs: "[OFFLINE SIMULATION] Executed Source-Priority algorithm. Weighted variables: priority tier, dates, and document specificity.",
        rankings: [
          {
            docTitle: "Audit Committee Reconciliation Notes",
            compositeScore: 9.8,
            reasoning: "Highest Priority Tier (High), most recent publish date (Nov 5, 2025), and highest specificity since it reconciles the previous documents."
          },
          {
            docTitle: "Q3 Earnings Press Release (Draft)",
            compositeScore: 6.5,
            reasoning: "Medium Priority, dated Oct 15, 2025. Promotional source, lacks final reconciliation authority."
          },
          {
            docTitle: "Q3 Financial Draft Report (Internal)",
            compositeScore: 5.8,
            reasoning: "Medium Priority, earliest date (Sep 30, 2025). Draft state superseded by the audit reports."
          }
        ]
      },
      verdict: {
        answer: "### Q3 2025 Financial Arbitration Verdict\n\nBased on the multi-agent evidence arbitration framework, here are the finalized figures for Q3 2025:\n\n1. **Recognized Revenue**: **$45.2M** (reconciled in [Audit Committee Reconciliation Notes])\n2. **Net Profit Margin**: **15.2%** (reconciled in [Audit Committee Reconciliation Notes])\n\n### Discrepancy Breakdown:\n* **The Revenue Conflict**: The draft press release ([Q3 Earnings Press Release (Draft)]) prematurely claimed **$48.5M** by including a **$3.3M Asia-Pac deal**. The Audit Committee adjusted this down to **$45.2M** because server installations were not complete before Sept 30, deferring the $3.3M APAC revenue to Q4. This matches the draft internal record of **$45.2M** ([Q3 Financial Draft Report (Internal)]).\n* **The Margin Conflict**: The internal draft reported **14.0%** due to supply chain overhead. The press release over-reported **16.5%** due to the unearned APAC deal. The audit committee resolved it at **15.2%** because they accounted for a **$540k tax-credit adjustment** that was missed in the initial draft.",
        confidence: 98,
        explanation: "The Audit Committee Reconciliation Notes hold absolute priority and represent the final chronological ledger (November 5, 2025). It successfully explains and accounts for both previous draft estimates.",
        agentLogs: "[OFFLINE SIMULATION] Formulated final verdict with 98% confidence. The conflicting documents represent a standard accounting adjustment pipeline where the latest audited ledger overrides the preliminary draft releases."
      },
      agentDialogue: [
        {
          agent: "Document Retrieval Agent",
          message: "I scanned the document database and retrieved 3 conflicting reports. There is a clear conflict between the draft press release and the audit reconciliation notes regarding Q3 revenue and net profit margins."
        },
        {
          agent: "Contradiction Detection Agent",
          message: "Confirmed. There is a $3.3M gap in revenue ($48.5M vs $45.2M). The conflict stems from different accounting treatements of the Asia-Pac deal. There are also three different values for the net profit margin (14.0%, 16.5%, and 15.2%)."
        },
        {
          agent: "Evidence Ranking Agent",
          message: "Evaluating authority. The Audit Reconciliation Notes has a 'High' priority tier and is the newest document (Nov 5, 2025). The Press Release and Financial Draft are earlier documents with 'Medium' priority. The Audit Notes represent the definitive reconciled record."
        },
        {
          agent: "Verdict Generation Agent",
          message: "Synthesizing resolution. I will rule in favor of the Audit Reconciliation Notes. Revenue is $45.2M and margin is 15.2%. I will detail the $3.3M APAC contract deferral and the $540k tax credit to explain why the drafts differed. Confidence score is 98%."
        }
      ],
      retrievedChunks: formattedRetrieved
    };
  } else if (scenarioType === 'covid') {
    return {
      retrieval: {
        agentLogs: "[OFFLINE SIMULATION] Retrieved guidelines on COVID antiviral Medication-X and beta-blocker Drug-Y from Metro Health, WHO, and Board Memo.",
        summary: "Documents show a contradiction in medical criteria for prescribing Medication-X and its safety with Drug-Y."
      },
      contradictions: {
        hasConflicts: true,
        conflicts: [
          {
            topic: "Medication-X Patient Eligibility",
            claimA: "Administer to all moderate and high-risk patients.",
            sourceA: "Metro Health Standard Clinic Guide (v4)",
            claimB: "Medication-X does not benefit moderate-risk patients; restrict to severely immunocompromised or high-risk patients.",
            sourceB: "WHO Consolidated Treatment Consensus",
            analysis: "Metro Health guides general clinical administration, whereas WHO restricts usage based on larger 2024 trial cohorts."
          },
          {
            topic: "Drug-Y Co-administration Safety",
            claimA: "Strictly contraindicated due to risk of prolonged QT interval.",
            sourceA: "Metro Health Standard Clinic Guide (v4)",
            claimB: "Can be combined safely under ECG observation; no elevated QT prolongation observed outside normal variance.",
            sourceB: "WHO Consolidated Treatment Consensus",
            analysis: "Opposing safety guidelines on drug interactions based on old clinical warnings versus new 2024 trial findings."
          }
        ],
        agentLogs: "[OFFLINE SIMULATION] Identified two major clinical contradictions: patient eligibility guidelines (broad vs restricted) and drug interaction warnings (contraindicated vs safe with ECG)."
      },
      ranking: {
        agentLogs: "[OFFLINE SIMULATION] Checked publication dates and priority tiers. WHO (2024, High) heavily overrides older Metro Health Guidelines (2023, Medium).",
        rankings: [
          {
            docTitle: "WHO Consolidated Treatment Consensus",
            compositeScore: 9.7,
            reasoning: "Highest priority (WHO Consensus), most recent scientific evidence based on larger clinical trials (2024 cohort, n=12,400)."
          },
          {
            docTitle: "Hospital Board Memo on Drug Guidelines",
            compositeScore: 8.5,
            reasoning: "Medium priority, dated Aug 2025. It represents the internal operational adaptation of the WHO guidelines, requiring baseline ECGs."
          },
          {
            docTitle: "Metro Health Standard Clinic Guide (v4)",
            compositeScore: 4.2,
            reasoning: "Medium priority, dated Jan 2023. This is outdated clinical literature superseded by the newer WHO randomized controlled trials."
          }
        ]
      },
      verdict: {
        answer: "### Antiviral Medication-X Clinical Verdict\n\nBased on the consolidated clinical evidence and priority ratings, the clinical protocol is resolved as follows:\n\n1. **Patient Eligibility**: Medication-X should be **restricted strictly to high-risk or severely immunocompromised patients** ([WHO Consolidated Treatment Consensus]). Large-scale clinical trials (n=12,400) proved there is **no statistically significant benefit** for moderate-risk patients, overriding the older clinical guidelines ([Metro Health Standard Clinic Guide (v4)]).\n2. **Drug-Y Co-administration**: Medication-X **can be combined safely with Drug-Y** (beta-blockers) under **ECG observation** ([WHO Consolidated Treatment Consensus], [Hospital Board Memo on Drug Guidelines]). Recent trial data disproved the absolute contraindication originally feared in 2023, provided a baseline ECG is performed to monitor normal variance.",
        confidence: 94,
        explanation: "The 2024 WHO Consensus utilizes high-scale randomized trials that disprove previous clinical assumptions from early 2023. The hospital's 2025 operational memo validates this, establishing ECG screening as the safe practical solution.",
        agentLogs: "[OFFLINE SIMULATION] Formulated medical verdict. Prioritized high-scale clinical trial findings from WHO over older regional clinical standard guides."
      },
      agentDialogue: [
        {
          agent: "Document Retrieval Agent",
          message: "I retrieved the clinic guide (2023), the WHO guidelines (2024), and the board memo (2025). We have direct discrepancies about whether Drug-Y can be taken with Medication-X."
        },
        {
          agent: "Contradiction Detection Agent",
          message: "The local guide calls it a strict contraindication, but WHO says it is safe. Also, who gets the drug varies: local says moderate risk, WHO says only high risk."
        },
        {
          agent: "Evidence Ranking Agent",
          message: "WHO has 'High' priority and is dated Dec 2024, utilizing a massive trial (n=12,400). The local guide is from Jan 2023. Scientific progression favors the WHO consensus, and the 2025 internal board memo acts as the practical operational compromise."
        },
        {
          agent: "Verdict Generation Agent",
          message: "Synthesizing consensus. I will draft the verdict favoring WHO guidelines: restrict to high-risk, and approve co-administration with cardiac beta-blockers under ECG monitoring as ordered in the 2025 board memo. Confidence is 94%."
        }
      ],
      retrievedChunks: formattedRetrieved
    };
  } else if (scenarioType === 'history') {
    return {
      retrieval: {
        agentLogs: "[OFFLINE SIMULATION] Scanned memory index. Retrieved archaeological excavation papers for the Temple of Apollo from 2012, 2018, and 2023.",
        summary: "Documents show conflicting dates for the Temple of Apollo founding: pottery style (1200 BCE) vs radiocarbon dating (1450 BCE)."
      },
      contradictions: {
        hasConflicts: true,
        conflicts: [
          {
            topic: "Founding Date of the Temple Complex",
            claimA: "Dated to circa 1200 BCE, coinciding with the late Bronze Age collapse, based on pottery typologies in Sector G.",
            sourceA: "Aegean Excavations Survey Vol 2",
            claimB: "Dated to 1450 BCE ± 30 years based on carbon-14 dating of charcoals found under the foundation stone.",
            sourceB: "Radiocarbon Dating Laboratory Report",
            analysis: "A chronological conflict of 250 years between style-based pottery dating and physical radioisotope dating."
          }
        ],
        agentLogs: "[OFFLINE SIMULATION] Identified a fundamental archaeological conflict between stylistic pottery dating (typology) and physical radioisotope dating (carbon-14 under foundation bedrock)."
      },
      ranking: {
        agentLogs: "[OFFLINE SIMULATION] Compiled source weights. The Mediterranean Archaeological Review (2023, High) acts as a high-authority syntheses that resolves the conflict chronological stratigraphy.",
        rankings: [
          {
            docTitle: "Mediterranean Archaeological Review",
            compositeScore: 9.9,
            reasoning: "Highest priority (High), latest dating (2023), and specific focus on resolving the pottery vs carbon-14 dating contradiction through micro-stratigraphy."
          },
          {
            docTitle: "Radiocarbon Dating Laboratory Report",
            compositeScore: 8.2,
            reasoning: "High priority, dated 2018. Provides hard empirical laboratory data (C-14), but lacks the stratigraphic historical context of the overall structure."
          },
          {
            docTitle: "Aegean Excavations Survey Vol 2",
            compositeScore: 5.0,
            reasoning: "Medium priority, dated 2012. Early survey representing partial stylistic excavation which has been expanded by later micro-stratigraphy."
          }
        ]
      },
      verdict: {
        answer: "### Temple of Apollo Archaeological Dating Verdict\n\nBased on the stratigraphic and empirical evidence, the dating conflict is resolved as follows:\n\n* **Bedrock Open-Air Shrine Founding**: **1450 BCE ± 30 years** ([Radiocarbon Dating Laboratory Report]). The hard radiocarbon analysis of charcoal beneath the foundation stone is empirical proof of earliest religious activity on the site.\n* **Standing Temple Complex Construction**: **circa 1200 BCE** ([Aegean Excavations Survey Vol 2]). The ceramic assemblages inside the cella fill accurately represent when the main stone temple standing today was erected.\n\n### Conflict Resolution:\nAs synthesized in the [Mediterranean Archaeological Review], there is **no absolute contradiction**, but rather an evolutionary progression. The 1450 BCE carbon dates originate from an older, pre-existing Mycenaean open-air shrine built directly on the bedrock. When the grand stone temple complex was built in 1200 BCE, builders constructed it directly on top of this sacred site, incorporating the older foundation stones. Therefore, **both dates are historically valid, representing distinct phases of sanctuary development**.",
        confidence: 99,
        explanation: "The Mediterranean Archaeological Review resolves the conflict chronologically through micro-stratigraphic profiling, demonstrating that both the stylistic ceramics and laboratory carbon dating represent true historical milestones of the site.",
        agentLogs: "[OFFLINE SIMULATION] Resolved Apollo site conflict. Chronological micro-stratigraphy confirms the older foundation dates a Mycenaean shrine while the stylistic dating reflects the standing Greek temple."
      },
      agentDialogue: [
        {
          agent: "Document Retrieval Agent",
          message: "I retrieved three articles spanning 11 years. There is an apparent 250-year gap between stylistic ceramic dating (1200 BCE) and C-14 lab dating (1450 BCE)."
        },
        {
          agent: "Contradiction Detection Agent",
          message: "This is a classical contradiction. Typology says 1200 BCE, but physical isotopes say 1450 BCE. They cannot both represent the creation of the exact same standing temple stone structure."
        },
        {
          agent: "Evidence Ranking Agent",
          message: "Analyzing data quality. The Carbon-14 report is empirical laboratory proof (2018, High). The 2023 Mediterranean Review is the newest and most comprehensive paper. It explicitly addresses this discrepancy using micro-stratigraphic methods."
        },
        {
          agent: "Verdict Generation Agent",
          message: "I will rule in accordance with the 2023 Mediterranean Review. The conflict is resolved by stating that the site began as a bedrock open-air shrine in 1450 BCE, which was later rebuilt as the grand standing stone temple in 1200 BCE. Both datings are correct in context. Confidence is 99%."
        }
      ],
      retrievedChunks: formattedRetrieved
    };
  } else {
    // Custom uploaded file fallback
    return {
      retrieval: {
        agentLogs: `[OFFLINE SIMULATION] Scanned uploaded files for query "${query}". Retrieved ${retrievedChunks.length} chunks.`,
        summary: `Retrieved material regarding "${query}" from custom uploaded files.`
      },
      contradictions: {
        hasConflicts: false,
        conflicts: [],
        agentLogs: "[OFFLINE SIMULATION] No explicit logical contradictions detected in custom text. Sources appear to be aligned or complementary."
      },
      ranking: {
        agentLogs: "[OFFLINE SIMULATION] Evaluated custom files based on priority settings.",
        rankings: formattedRetrieved.slice(0, 3).map((rc, idx) => ({
          docTitle: rc.docTitle,
          compositeScore: 9.0 - (idx * 1.5),
          reasoning: `Semantic similarity match of ${(rc.score * 100).toFixed(0)}%, set to ${rc.priority} priority tier.`
        }))
      },
      verdict: {
        answer: `### Custom Search Result\n\nI searched your uploaded documents for "${query}".\n\nBased on your retrieved documents (such as [${formattedRetrieved[0]?.docTitle || 'Document'}]), here is a summary:\n\n${formattedRetrieved.map(rc => `* **From ${rc.docTitle}**: ${rc.text.substring(0, 200)}...`).join('\n\n')}\n\n*To enable real-time semantic synthesis, contradiction mapping, and full 4-agent dialogue, please configure your \`GEMINI_API_KEY\` in **Settings > Secrets**.*`,
        confidence: 80,
        explanation: "Running in Offline Simulation Mode. Results are compiled via basic text similarity matching.",
        agentLogs: "[OFFLINE SIMULATION] Synthesized a compiled overview from custom text matches."
      },
      agentDialogue: [
        {
          agent: "Document Retrieval Agent",
          message: `I located ${retrievedChunks.length} text blocks matching the search phrase.`
        },
        {
          agent: "Contradiction Detection Agent",
          message: "No clear contradictions found in the custom text chunks. The sources are compiled side-by-side."
        },
        {
          agent: "Evidence Ranking Agent",
          message: "Documents ranked according to their user priority settings and text match similarity."
        },
        {
          agent: "Verdict Generation Agent",
          message: "Consolidated answers from custom files. Prompting user to add GEMINI_API_KEY for true AI arbitration."
        }
      ],
      retrievedChunks: formattedRetrieved
    };
  }
}

// Serve Vite-built SPA and handle development reload
(async () => {
  const isProduction = process.env.NODE_ENV === 'production' || 
                       moduleFilename.endsWith('.cjs') || 
                       !fs.existsSync(path.join(process.cwd(), 'server.ts'));

  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  } else {
    let distPath = path.join(process.cwd(), 'dist');
    if (!fs.existsSync(path.join(distPath, 'index.html'))) {
      if (fs.existsSync(path.join(moduleDirname, 'index.html'))) {
        distPath = moduleDirname;
      } else if (fs.existsSync(path.join(moduleDirname, 'dist', 'index.html'))) {
        distPath = path.join(moduleDirname, 'dist');
      }
    }
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }
  
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
})();
