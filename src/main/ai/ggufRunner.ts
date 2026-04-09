import * as fs from 'node:fs'
import * as path from 'node:path'
import * as crypto from 'node:crypto'

interface GGUFConfig {
  modelPath: string
  contextSize: number
  temperature: number
  topP: number
  maxTokens: number
}

export class GGUFRunner {
  private modelPath: string
  private config: GGUFConfig
  private ollamaEndpoint: string = 'http://localhost:11434'
  private modelName: string = 'granite-local'

  constructor(config: Partial<GGUFConfig> = {}) {
    this.config = {
      modelPath: config.modelPath ?? 'D:\\granite-3.0-8b-instruct-Q4_K_M.gguf',
      contextSize: config.contextSize ?? 2048,
      temperature: config.temperature ?? 0.7,
      topP: config.topP ?? 0.9,
      maxTokens: config.maxTokens ?? 4096,
    }
    this.modelPath = this.config.modelPath
  }

  async checkModelExists(): Promise<boolean> {
    try {
      await fs.promises.access(this.modelPath, fs.constants.F_OK)
      return true
    } catch {
      return false
    }
  }

  async calculateSHA256(): Promise<string> {
    return new Promise((resolve, reject) => {
      const hash = crypto.createHash('sha256')
      const stream = fs.createReadStream(this.modelPath)
      
      stream.on('data', (data) => hash.update(data))
      stream.on('end', () => resolve(hash.digest('hex')))
      stream.on('error', reject)
    })
  }

  async uploadBlob(): Promise<string> {
    console.log('[GGUFRunner] Calculating SHA256 of GGUF file...')
    const digest = await this.calculateSHA256()
    const fullDigest = `sha256:${digest}`
    console.log(`[GGUFRunner] File digest: ${fullDigest}`)

    // Check if blob already exists
    try {
      const checkResponse = await fetch(`${this.ollamaEndpoint}/api/blobs/${fullDigest}`, {
        method: 'HEAD',
      })
      
      if (checkResponse.ok) {
        console.log('[GGUFRunner] Blob already exists in Ollama')
        return fullDigest
      }
    } catch (error) {
      // Blob doesn't exist, will upload
    }

    // Upload the blob using streaming to avoid memory issues
    console.log('[GGUFRunner] Uploading GGUF file to Ollama (this may take a moment)...')
    
    const stats = await fs.promises.stat(this.modelPath)
    const fileSize = stats.size
    console.log(`[GGUFRunner] File size: ${(fileSize / 1024 / 1024 / 1024).toFixed(2)} GB`)

    // Read file as a stream and convert to ArrayBuffer in chunks
    const fileHandle = await fs.promises.open(this.modelPath, 'r')
    
    try {
      // Use a ReadableStream for fetch body
      let uploadedBytes = 0
      const chunkSize = 1024 * 1024 * 10 // 10MB chunks
      
      const stream = new ReadableStream({
        async pull(controller) {
          const buffer = Buffer.alloc(chunkSize)
          const { bytesRead } = await fileHandle.read(buffer, 0, chunkSize, uploadedBytes)
          
          if (bytesRead === 0) {
            controller.close()
            return
          }
          
          uploadedBytes += bytesRead
          controller.enqueue(new Uint8Array(buffer.slice(0, bytesRead)))
        }
      })

      const response = await fetch(`${this.ollamaEndpoint}/api/blobs/${fullDigest}`, {
        method: 'POST',
        body: stream,
        duplex: 'half',
      } as any)

      if (!response.ok) {
        const error = await response.text()
        throw new Error(`Failed to upload blob to Ollama: ${error}`)
      }

      console.log('[GGUFRunner] Blob uploaded successfully')
      return fullDigest
    } finally {
      await fileHandle.close()
    }
  }

  async ensureModelImported(): Promise<void> {
    // Check if model is already imported in Ollama
    try {
      const response = await fetch(`${this.ollamaEndpoint}/api/tags`)
      const data = await response.json()
      const models = data.models || []
      const exists = models.some((m: any) => m.name === this.modelName || m.name === `${this.modelName}:latest`)
      
      if (exists) {
        console.log('[GGUFRunner] Model already imported to Ollama')
        return
      }
    } catch (error) {
      console.log('[GGUFRunner] Could not check Ollama models, will try to import')
    }

    // Upload the GGUF file as a blob
    const digest = await this.uploadBlob()
    const filename = path.basename(this.modelPath)

    // Create the model using the blob
    console.log('[GGUFRunner] Creating model from blob...')
    
    const response = await fetch(`${this.ollamaEndpoint}/api/create`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: this.modelName,
        files: {
          [filename]: digest,
        },
      }),
    })

    if (!response.ok) {
      const error = await response.text()
      throw new Error(`Failed to create model from blob: ${error}`)
    }

    // Wait for the response to complete
    const reader = response.body?.getReader()
    if (reader) {
      const decoder = new TextDecoder()
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        const text = decoder.decode(value)
        console.log('[GGUFRunner]', text)
      }
    }

    console.log('[GGUFRunner] Model created successfully')
  }

  async generateText(prompt: string, onChunk?: (chunk: string) => void): Promise<string> {
    if (!await this.checkModelExists()) {
      throw new Error(`GGUF model not found at: ${this.modelPath}`)
    }

    // Ensure model is imported to Ollama
    await this.ensureModelImported()

    // Use Ollama API for generation with streaming
    const response = await fetch(`${this.ollamaEndpoint}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: this.modelName,
        prompt: prompt,
        stream: true,
        options: {
          temperature: this.config.temperature,
          top_p: this.config.topP,
          num_ctx: this.config.contextSize,
          num_predict: this.config.maxTokens,
        },
      }),
    })

    if (!response.ok) {
      throw new Error(`Ollama API error: ${response.status} ${response.statusText}`)
    }

    let fullText = ''
    const reader = response.body?.getReader()
    
    if (!reader) {
      throw new Error('No response body')
    }

    const decoder = new TextDecoder()
    
    while (true) {
      const { done, value } = await reader.read()
      if (done) break

      const chunk = decoder.decode(value, { stream: true })
      const lines = chunk.split('\n').filter(line => line.trim())

      for (const line of lines) {
        try {
          const data = JSON.parse(line)
          if (data.response) {
            fullText += data.response
            if (onChunk) onChunk(data.response)
          }
        } catch (e) {
          // Skip invalid JSON
        }
      }
    }

    return fullText
  }
}

export async function createGGUFRunner(modelPath?: string): Promise<GGUFRunner> {
  const runner = new GGUFRunner(modelPath ? { modelPath } : undefined)
  
  if (!await runner.checkModelExists()) {
    throw new Error(`GGUF model not found. Please ensure the model exists at: ${runner['modelPath']}`)
  }
  
  return runner
}
