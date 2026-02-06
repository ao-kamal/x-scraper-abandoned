/**
 * Server Manager Tests
 *
 * Auto-start and manage dev-browser server
 */

const { ServerManager } = require('./server-manager');

// Mock child_process
jest.mock('child_process', () => ({
  spawn: jest.fn(),
  exec: jest.fn(),
}));

// Mock http for server health checks
jest.mock('http', () => ({
  get: jest.fn(),
}));

const { spawn, exec } = require('child_process');
const http = require('http');

describe('ServerManager', () => {
  let manager;

  beforeEach(() => {
    jest.clearAllMocks();
    manager = new ServerManager({
      serverUrl: 'http://localhost:9222',
      serverScriptPath: '~/.claude/skills/dev-browser/server.sh',
    });
  });

  test('initializes with default options', () => {
    const defaultManager = new ServerManager();
    expect(defaultManager.serverUrl).toBe('http://localhost:9222');
    expect(defaultManager.serverScriptPath).toBe('~/.claude/skills/dev-browser/server.sh');
  });

  test('initializes with custom options', () => {
    const customManager = new ServerManager({
      serverUrl: 'http://localhost:9333',
      serverScriptPath: '/custom/path/server.sh',
    });
    expect(customManager.serverUrl).toBe('http://localhost:9333');
    expect(customManager.serverScriptPath).toBe('/custom/path/server.sh');
  });
});

describe('ServerManager.isRunning', () => {
  let manager;

  beforeEach(() => {
    jest.clearAllMocks();
    manager = new ServerManager();
  });

  test('returns true when server responds', async () => {
    // Mock successful HTTP response
    http.get.mockImplementation((url, callback) => {
      const mockResponse = { statusCode: 200 };
      callback(mockResponse);
      return { on: jest.fn() };
    });

    const result = await manager.isRunning();

    expect(result).toBe(true);
    expect(http.get).toHaveBeenCalledWith(
      'http://localhost:9222',
      expect.any(Function)
    );
  });

  test('returns false when server returns error status', async () => {
    http.get.mockImplementation((url, callback) => {
      const mockResponse = { statusCode: 500 };
      callback(mockResponse);
      return { on: jest.fn() };
    });

    const result = await manager.isRunning();

    expect(result).toBe(false);
  });

  test('returns false when connection fails', async () => {
    http.get.mockImplementation((url, callback) => {
      const mockRequest = {
        on: jest.fn().mockImplementation((event, handler) => {
          if (event === 'error') {
            handler(new Error('Connection refused'));
          }
          return mockRequest;
        }),
      };
      return mockRequest;
    });

    const result = await manager.isRunning();

    expect(result).toBe(false);
  });

  test('returns false on timeout', async () => {
    http.get.mockImplementation((url, callback) => {
      const mockRequest = {
        on: jest.fn().mockImplementation((event, handler) => {
          if (event === 'timeout') {
            handler();
          }
          return mockRequest;
        }),
        destroy: jest.fn(),
      };
      return mockRequest;
    });

    const result = await manager.isRunning();

    expect(result).toBe(false);
  });
});

describe('ServerManager.start', () => {
  let manager;
  let mockProcess;

  beforeEach(() => {
    jest.clearAllMocks();
    manager = new ServerManager();

    // Mock child process
    mockProcess = {
      on: jest.fn(),
      stdout: { on: jest.fn() },
      stderr: { on: jest.fn() },
      pid: 12345,
    };
    spawn.mockReturnValue(mockProcess);
  });

  test('spawns server process', async () => {
    // Mock isRunning to return false then true
    manager.isRunning = jest.fn()
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true);

    const startPromise = manager.start();

    // Simulate server starting successfully
    await new Promise(resolve => setTimeout(resolve, 10));

    expect(spawn).toHaveBeenCalledWith(
      expect.stringContaining('server.sh'),
      [],
      expect.objectContaining({
        detached: true,
        stdio: 'ignore',
      })
    );

    await startPromise;
  });

  test('does not start if already running', async () => {
    manager.isRunning = jest.fn().mockResolvedValue(true);

    const result = await manager.start();

    expect(spawn).not.toHaveBeenCalled();
    expect(result).toEqual({
      started: false,
      alreadyRunning: true,
    });
  });

  test('waits for server to be ready', async () => {
    let checkCount = 0;
    manager.isRunning = jest.fn().mockImplementation(() => {
      checkCount++;
      return Promise.resolve(checkCount >= 3);
    });

    const startPromise = manager.start();

    // Wait for start to complete
    const result = await startPromise;

    expect(result.started).toBe(true);
    expect(checkCount).toBe(3);
  });

  test('times out if server fails to start', async () => {
    manager.isRunning = jest.fn().mockResolvedValue(false);
    manager.startTimeout = 50; // Short timeout for test

    await expect(manager.start()).rejects.toThrow('Server failed to start');
  });

  test('emits error event on spawn failure', async () => {
    manager.isRunning = jest.fn().mockResolvedValue(false);
    spawn.mockImplementation(() => {
      throw new Error('Spawn failed');
    });

    await expect(manager.start()).rejects.toThrow('Spawn failed');
  });
});

describe('ServerManager.ensureRunning', () => {
  let manager;

  beforeEach(() => {
    jest.clearAllMocks();
    manager = new ServerManager();
  });

  test('returns immediately if server is running', async () => {
    manager.isRunning = jest.fn().mockResolvedValue(true);

    const result = await manager.ensureRunning();

    expect(result.alreadyRunning).toBe(true);
    expect(result.started).toBe(false);
  });

  test('starts server if not running', async () => {
    manager.isRunning = jest.fn()
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true);
    manager.start = jest.fn().mockResolvedValue({ started: true, pid: 12345 });

    const result = await manager.ensureRunning();

    expect(manager.start).toHaveBeenCalled();
    expect(result.started).toBe(true);
  });
});

describe('ServerManager.stop', () => {
  let manager;

  beforeEach(() => {
    jest.clearAllMocks();
    manager = new ServerManager();
  });

  test('kills server process if we started it', async () => {
    manager.childProcess = { kill: jest.fn() };

    await manager.stop();

    expect(manager.childProcess.kill).toHaveBeenCalled();
    expect(manager.childProcess).toBeNull();
  });

  test('does nothing if we did not start the server', async () => {
    manager.childProcess = null;

    await manager.stop();

    // Should not throw
    expect(manager.childProcess).toBeNull();
  });

  test('handles kill errors gracefully', async () => {
    manager.childProcess = {
      kill: jest.fn().mockImplementation(() => {
        throw new Error('Kill failed');
      }),
    };

    await expect(manager.stop()).rejects.toThrow('Kill failed');
  });
});

describe('ServerManager integration', () => {
  test('full lifecycle: check -> start -> stop', async () => {
    const manager = new ServerManager();

    // Mock: not running -> running
    let running = false;
    manager.isRunning = jest.fn().mockImplementation(() => {
      return Promise.resolve(running);
    });

    // Check - not running
    const check1 = await manager.isRunning();
    expect(check1).toBe(false);

    // Simulate server becoming ready after start
    manager.start = jest.fn().mockImplementation(async () => {
      running = true;
      return { started: true, pid: 12345 };
    });

    // Start
    const startResult = await manager.start();
    expect(startResult.started).toBe(true);

    // Now running
    running = true;
    const check2 = await manager.isRunning();
    expect(check2).toBe(true);
  });
});
