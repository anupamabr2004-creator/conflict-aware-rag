# Conflict-Aware Multi-Agent RAG Engine

A sophisticated, full-stack **Conflict-Aware Retrieval-Augmented Generation (RAG) Engine** designed to ingest, process, search, and reconcile conflicting information across multiple source documents. 

The system leverages a multi-agent orchestration architecture to run semantic checks, rank source credibility based on user-defined priority levels and publication recency, and synthesize an arbitrated, cited verdict using advanced Gemini LLM agents.

---

## 🚀 Key Features

*   **Multi-Format Document Ingestion**: Ingest and process plain text, Microsoft Word documents (`.docx`), and PDF files (`.pdf`) using robust server-side parsing.
*   **Hierarchical Priority Tiers & Recency Weights**: Apply user-defined priority levels (High, Medium, Low) and publication dates to sources to inform the credibility scoring model.
*   **Dual-Core Multi-Agent Execution**:
    *   **Primary Python Pipeline**: Built on `LangChain` and `CrewAI`, executing vector store querying (FAISS/SentenceTransformers) and agent arbitration.
    *   **High-Fidelity Node.js Fallback**: An autonomous server-side implementation utilizing the latest `@google/genai` SDK and `gemini-2.5-flash` with structured JSON outputs, guaranteeing absolute uptime and reliable multi-agent dialogue.
*   **4-Agent Collaborative Dialogue & Consensus**:
    1.  **Document Retrieval Agent**: Evaluates search relevance.
    2.  **Contradiction Detection Agent**: Performs deep semantic discrepancy checks across independent sources.
    3.  **Evidence Ranking Agent**: Calculates composite trust weightings using user priorities and publication dates.
    4.  **Verdict Generation Agent (Arbitrator)**: Synthesizes a cited, evidence-backed answer that resolves conflicts.
*   **Responsive Modern UI**: Built with React, TypeScript, Tailwind CSS v4, and Motion layout transitions for an immersive data-dense dashboard.

---

## 🛠️ Architecture

```
                       ┌─────────────────────────┐
                       │  React Front-End (SPA)  │
                       └────────────┬────────────┘
                                    │ HTTP / JSON
                                    ▼
                       ┌─────────────────────────┐
                       │   Node/Express Server   │
                       └────────────┬────────────┘
                                    │
             ┌──────────────────────┴──────────────────────┐
             │ (Success)                                   │ (Fallback / Offline)
             ▼                                             ▼
┌───────────────────────────┐                ┌───────────────────────────┐
│     Python Pipeline       │                │    Native Node.js Llama   │
│  LangChain + CrewAI RAG   │                │   / Gemini 2.5 Flash      │
└───────────────────────────┘                └───────────────────────────┘
```

---

## 📦 Project Structure

*   `src/`: React frontend source code (components, styles, states, types).
*   `server.ts`: Full-stack Express server acting as API gateway, document ingestion controller, and fallback orchestrator.
*   `pipeline.py`: Python CLI execution engine powering the LangChain/CrewAI agent pipeline.
*   `data-store.json`: Lightweight local flat-file storage for ingested documents, chunks, and metadata.

---

## ⚙️ Local Installation & Setup

Follow these steps to run the application on your local development environment:

### Prerequisites
*   **Node.js**: v18 or higher
*   **Python**: v3.10 or higher

### 1. Clone & Install Node.js Dependencies
```bash
git clone <your-repository-url>
cd conflict-aware-rag-pipeline
npm install
```

### 2. Configure Your Environment
Create a `.env` file at the root of the project:
```env
GEMINI_API_KEY=your_gemini_api_key_here
```

### 3. Setup Python Virtual Environment (Optional but Recommended)
For running the primary Python RAG pipeline:
```bash
python -m venv venv

# Activate on Windows:
venv\Scripts\activate
# Activate on macOS/Linux:
source venv/bin/activate

# Install Python requirements (if package lists are maintained):
pip install langchain crewai faiss-cpu sentence-transformers
```

### 4. Running the App
Start the full-stack development server:
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) in your web browser.

---

## 🛡️ License
This project is licensed under the MIT License.
