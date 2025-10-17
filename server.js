import express from 'express';
import cors from 'cors';
import { exec } from 'child_process';
import { promisify } from 'util';
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';

const execAsync = promisify(exec);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = 3001;

app.use(cors());
app.use(express.json());

// Create temp directory if it doesn't exist
const tempDir = path.join(__dirname, 'temp');

// Cleanup function for temp files
async function cleanupTempFile(filePath) {
  try {
    await fs.unlink(filePath);
  } catch (error) {
    console.error('Error cleaning up temp file:', error);
  }
}

// Execute code based on language
app.post('/api/execute', async (req, res) => {
  const { code, language } = req.body;

  if (!code || !language) {
    return res.status(400).json({ error: 'Code and language are required' });
  }

  let tempFile;
  let command;
  const timestamp = Date.now();

  try {
    switch (language) {
      case 'javascript': {
        tempFile = path.join(tempDir, `temp_${timestamp}.js`);
        await fs.writeFile(tempFile, code);
        command = `node "${tempFile}"`;
        break;
      }

      case 'typescript': {
        tempFile = path.join(tempDir, `temp_${timestamp}.ts`);
        await fs.writeFile(tempFile, code);
        // Use ts-node to execute TypeScript directly
        command = `npx ts-node "${tempFile}"`;
        break;
      }

      case 'python': {
        tempFile = path.join(tempDir, `temp_${timestamp}.py`);
        await fs.writeFile(tempFile, code);
        command = `python "${tempFile}"`;
        break;
      }

      case 'csharp': {
        tempFile = path.join(tempDir, `temp_${timestamp}.cs`);
        await fs.writeFile(tempFile, code);
        // For C#, we need to compile and run
        const exeFile = path.join(tempDir, `temp_${timestamp}.exe`);
        command = `csc /out:"${exeFile}" "${tempFile}" && "${exeFile}"`;
        break;
      }

      case 'java': {
        tempFile = path.join(tempDir, `temp_${timestamp}.java`);
        await fs.writeFile(tempFile, code);
        // For Java, we need to compile and run
        // Extract class name from code (assumes public class exists)
        const classNameMatch = code.match(/public\s+class\s+(\w+)/);
        const className = classNameMatch ? classNameMatch[1] : `temp_${timestamp}`;
        const javaFile = path.join(tempDir, `${className}.java`);
        
        // Rename file to match class name
        await fs.writeFile(javaFile, code);
        command = `javac "${javaFile}" && java -cp "${tempDir}" ${className}`;
        tempFile = javaFile; // Update tempFile reference for cleanup
        break;
      }

      case 'go': {
        tempFile = path.join(tempDir, `temp_${timestamp}.go`);
        await fs.writeFile(tempFile, code);
        // Go can be run directly without compilation step visible to user
        command = `go run "${tempFile}"`;
        break;
      }

      default:
        return res.status(400).json({ error: `Unsupported language: ${language}` });
    }

    // Execute the command with a timeout
    const { stdout, stderr } = await execAsync(command, {
      timeout: 10000, // 10 second timeout
      maxBuffer: 1024 * 1024, // 1MB buffer
    });

    // Cleanup temp file
    if (tempFile) {
      await cleanupTempFile(tempFile);
      // Also cleanup .exe file for C#
      if (language === 'csharp') {
        const exeFile = path.join(tempDir, `temp_${timestamp}.exe`);
        await cleanupTempFile(exeFile);
      }
      // Also cleanup .class file for Java
      if (language === 'java') {
        const classNameMatch = code.match(/public\s+class\s+(\w+)/);
        const className = classNameMatch ? classNameMatch[1] : `temp_${timestamp}`;
        const classFile = path.join(tempDir, `${className}.class`);
        await cleanupTempFile(classFile);
      }
    }

    res.json({
      output: stdout || stderr || 'Code executed successfully (no output)',
      error: null,
    });
  } catch (error) {
    // Cleanup temp file on error
    if (tempFile) {
      await cleanupTempFile(tempFile);
    }

    const errorMessage = error.stderr || error.message || 'Unknown error occurred';
    res.json({
      output: '',
      error: errorMessage,
    });
  }
});

// Initialize server
async function startServer() {
  try {
    // Create temp directory
    await fs.mkdir(tempDir, { recursive: true });
    
    // Start listening
    app.listen(PORT, () => {
      console.log(`Code execution server running on http://localhost:${PORT}`);
    });
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
}

startServer();
