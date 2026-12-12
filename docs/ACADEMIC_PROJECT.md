# FinChat AI — Final-year project guide

## Abstract
FinChat AI is a financial document question-answering application using retrieval-augmented generation (RAG). A React interface communicates with an Express API and a FastAPI document processing and retrieval service. The project aims to reduce the effort of finding and interpreting financial information while keeping source evidence available.

## Objectives
- Extract and index financial document content.
- Retrieve relevant evidence for natural-language questions.
- Generate grounded responses using configured language-model providers.
- Present conversations and analysis in a responsive SaaS-style workspace.

## Architecture
React/Vite → Express/MongoDB → FastAPI → document parsing, vector retrieval and LLM generation.

## Demonstration plan
1. Start all three services using the README.
2. Register a test user and sign in.
3. Upload a synthetic financial report and wait for processing.
4. Ask for a revenue figure and compare it with the original document.
5. Ask a follow-up and a question whose answer is absent.
6. Check source references, history and light/dark theme.
7. Sign in as another test user and verify document isolation.

## Viva preparation
- What is RAG? Retrieval supplies relevant external evidence to a language model at generation time.
- Why embeddings? They represent semantic similarity for retrieval.
- Why separate FastAPI? Python supports document processing and ML libraries while Express handles application APIs.
- How do you evaluate accuracy? Compare retrieved evidence and generated answers against known reference answers; measure retrieval recall and citation correctness.
- What are limitations? OCR errors, retrieval misses, provider availability, numerical errors and unverified deployment security.

## Evaluation
Record actual results for upload, retrieval, citation correctness, unsupported questions, isolation and latency. No measured accuracy or latency is claimed in this package.
