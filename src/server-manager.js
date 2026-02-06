/**
 * Server Manager
 *
 * Auto-start and manage dev-browser server
 */

const { spawn } = require('child_process');
const http = require('http');
const { EventEmitter } = require('events');
const path = require('path');
const os = require('os');
const fs = require('fs');

/**
 * ServerManager class for managing the dev-browser server lifecycle
 */
class ServerManager extends EventEmitter {
  constructor(options = {}) {
    super();

    this.serverUrl = options.serverUrl || 'http://localhost:9222';
    this.serverScriptPath = options.serverScriptPath || '~/.claude/skills/dev-browser/server.sh';
    this.startTimeout = options.startTimeout || 60000; // 60 seconds default (npm install can take time)
    this.checkInterval = options.checkInterval || 1000; // 1s between checks

    this.childProcess = null;
    this.didStartServer = false;
  }

  /**
   * Check if the server is running and healthy
   * @returns {Promise<boolean>}
   */
  isRunning() {
    return new Promise((resolve) => {
      const request = http.get(this.serverUrl, (response) => {
        // Server is running if we get a 200 OK with JSON
        if (response.statusCode === 200) {
          let data = '';
          response.on('data', (chunk) => {
            data += chunk;
          });
          response.on('end', () => {
            try {
              const info = JSON.parse(data);
              // Verify it has the expected wsEndpoint field
              resolve(!!info.wsEndpoint);
            } catch {
              resolve(false);
            }
          });
        } else {
          resolve(false);
        }
      });

      request.on('error', () => {
        resolve(false);
      });

      request.on('timeout', () => {
        request.destroy();
        resolve(false);
      });

      // Set a timeout for the request
      request.setTimeout(5000);
    });
  }

  /**
   * Start the dev-browser server
   * @returns {Promise<Object>}
   */
  async start() {
    // Check if already running
    const running = await this.isRunning();
    if (running) {
      return {
        started: false,
        alreadyRunning: true,
      };
    }

    // Expand tilde in path and resolve to absolute path
    const scriptPath = this.expandPath(this.serverScriptPath);

    // Verify the script exists
    if (!fs.existsSync(scriptPath)) {
      throw new Error(`Server script not found: ${scriptPath}`);
    }

    // Get the directory where the script is located
    const scriptDir = path.dirname(scriptPath);

    try {
      // Spawn the server process
      // Use bash explicitly for .sh scripts
      this.childProcess = spawn('bash', [scriptPath], {
        detached: false, // Keep attached so we can see output/errors
        stdio: 'pipe',
        cwd: scriptDir, // Run from the script's directory
        env: {
          ...process.env,
          FORCE_COLOR: '0', // Disable colored output for cleaner logs
        },
      });

      this.didStartServer = true;

      // Handle process output for debugging
      this.childProcess.stdout.on('data', (data) => {
        const output = data.toString().trim();
        if (output) {
          this.emit('output', output);
        }
      });

      this.childProcess.stderr.on('data', (data) => {
        const output = data.toString().trim();
        if (output) {
          this.emit('error', new Error(output));
        }
      });

      // Handle process errors
      this.childProcess.on('error', (error) => {
        this.emit('error', error);
      });

      this.childProcess.on('exit', (code) => {
        if (code !== 0 && code !== null) {
          this.emit('error', new Error(`Server process exited with code ${code}`));
        }
        this.childProcess = null;
        this.didStartServer = false;
      });

      // Wait for server to be ready
      const startTime = Date.now();
      while (Date.now() - startTime < this.startTimeout) {
        const isReady = await this.isRunning();
        if (isReady) {
          return {
            started: true,
            pid: this.childProcess.pid,
          };
        }

        // Check if process died
        if (this.childProcess.exitCode !== null) {
          throw new Error(`Server process exited with code ${this.childProcess.exitCode}`);
        }

        // Wait before checking again
        await this.sleep(this.checkInterval);
      }

      // Timeout reached - clean up
      throw new Error('Server failed to start within timeout period');
    } catch (error) {
      // Clean up if start failed
      await this.stop();
      throw error;
    }
  }

  /**
   * Ensure server is running (start if not)
   * @returns {Promise<Object>}
   */
  async ensureRunning() {
    const running = await this.isRunning();

    if (running) {
      return {
        started: false,
        alreadyRunning: true,
      };
    }

    return await this.start();
  }

  /**
   * Stop the server (only if we started it)
   */
  async stop() {
    if (this.childProcess && this.didStartServer) {
      // Kill the process group to ensure all children are terminated
      try {
        if (process.platform === 'win32') {
          this.childProcess.kill('SIGTERM');
        } else {
          // On Unix, kill the process group
          process.kill(-this.childProcess.pid, 'SIGTERM');
        }
      } catch {
        // Process may already be dead
      }

      // Give it a moment to shut down gracefully
      await this.sleep(1000);

      // Force kill if still running
      if (this.childProcess && !this.childProcess.killed) {
        this.childProcess.kill('SIGKILL');
      }

      this.childProcess = null;
      this.didStartServer = false;
    }
  }

  /**
   * Get server info (wsEndpoint, etc.)
   * @returns {Promise<Object|null>}
   */
  async getServerInfo() {
    return new Promise((resolve) => {
      const request = http.get(this.serverUrl, (response) => {
        if (response.statusCode === 200) {
          let data = '';
          response.on('data', (chunk) => {
            data += chunk;
          });
          response.on('end', () => {
            try {
              resolve(JSON.parse(data));
            } catch {
              resolve(null);
            }
          });
        } else {
          resolve(null);
        }
      });

      request.on('error', () => {
        resolve(null);
      });

      request.setTimeout(5000, () => {
        request.destroy();
        resolve(null);
      });
    });
  }

  /**
   * Sleep for specified duration
   * @param {number} ms - Milliseconds to sleep
   * @returns {Promise}
   */
  sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  /**
   * Expand tilde (~) in file paths
   * @param {string} filePath - Path that may contain ~
   * @returns {string} - Expanded path
   */
  expandPath(filePath) {
    if (filePath.startsWith('~/')) {
      return path.join(os.homedir(), filePath.slice(2));
    }
    return filePath;
  }
}

module.exports = {
  ServerManager,
};
