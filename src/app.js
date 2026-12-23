/** Composition root for the backend: constructs repositories, services and controllers, configures Express middleware, and serves the API and browser assets. */

import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';

import { loadConfig, getCurrentAppDate } from './config/env.js';
import { createPool } from './infra/db/pool.js';
import { TransactionManager } from './infra/db/TransactionManager.js';

import { UserRepository } from './infra/repositories/UserRepository.js';
import { SessionStore } from './infra/repositories/SessionStore.js';
import { ResetOtpRepository } from './infra/repositories/ResetOtpRepository.js';
import { LoginAttemptRepository } from './infra/repositories/LoginAttemptRepository.js';
import { AccountRepository } from './infra/repositories/AccountRepository.js';
import { CategoryRepository } from './infra/repositories/CategoryRepository.js';
import { RecordRepository } from './infra/repositories/RecordRepository.js';
import { BudgetRepository } from './infra/repositories/BudgetRepository.js';

import { PasswordHasher } from './infra/services/PasswordHasher.js';
import { EmailService } from './infra/services/EmailService.js';
import { CsvExporter } from './infra/services/CsvExporter.js';
import { PdfExporter } from './infra/services/PdfExporter.js';

import { CategoryService } from './application/CategoryService.js';
import { AuthService } from './application/AuthService.js';
import { AccountService } from './application/AccountService.js';
import { BudgetService } from './application/BudgetService.js';
import { RecordService } from './application/RecordService.js';
import { ReportService } from './application/ReportService.js';
import { ExportService } from './application/ExportService.js';

import { AuthController } from './presentation/controllers/AuthController.js';
import { AccountController } from './presentation/controllers/AccountController.js';
import { CategoryController } from './presentation/controllers/CategoryController.js';
import { RecordController } from './presentation/controllers/RecordController.js';
import { BudgetController } from './presentation/controllers/BudgetController.js';
import { ReportController } from './presentation/controllers/ReportController.js';
import { ExportController } from './presentation/controllers/ExportController.js';

import { createRateLimiter } from './presentation/middleware/rateLimiter.js';
import { createSessionAuth } from './presentation/middleware/sessionAuth.js';
import { createCsrfProtection } from './presentation/middleware/csrfProtection.js';
import { notFoundHandler, errorHandler } from './presentation/middleware/errorHandler.js';
import { createApiRouter } from './presentation/routes/index.js';

/**
 * Composition root: wire all 4 layers and return configured Express application.
 * @param {{ pool?: import('pg').Pool, config?: object, emailService?: object }} [deps={}]
 * @returns {import('express').Express}
 */
export function createApp(deps = {}) {
  const config = deps.config || loadConfig();
  const pool = deps.pool || createPool(config);

  const transactionManager = new TransactionManager(pool);
  const userRepository = new UserRepository(pool);
  const sessionStore = new SessionStore(pool);
  const resetOtpRepository = new ResetOtpRepository(pool);
  const loginAttemptRepository = new LoginAttemptRepository(pool);
  const accountRepository = new AccountRepository(pool);
  const categoryRepository = new CategoryRepository(pool);
  const recordRepository = new RecordRepository(pool);
  const budgetRepository = new BudgetRepository(pool);

  const passwordHasher = new PasswordHasher({ config });
  const emailService = deps.emailService || new EmailService({ config });
  const csvExporter = new CsvExporter();
  const pdfExporter = new PdfExporter();

  const categoryService = new CategoryService({
    categoryRepository,
    recordRepository,
    budgetRepository,
    transactionManager
  });

  const authService = new AuthService({
    userRepository,
    resetOtpRepository,
    loginAttemptRepository,
    sessionStore,
    passwordHasher,
    emailService,
    categoryService,
    transactionManager,
    config
  });

  const accountService = new AccountService({
    accountRepository,
    recordRepository,
    userRepository,
    transactionManager,
    config
  });

  const budgetService = new BudgetService({
    budgetRepository,
    categoryRepository,
    recordRepository,
    config
  });

  const recordService = new RecordService({
    recordRepository,
    accountRepository,
    categoryRepository,
    budgetService,
    transactionManager,
    config
  });

  const reportService = new ReportService({
    accountRepository,
    recordRepository,
    categoryRepository,
    budgetRepository,
    config
  });

  const exportService = new ExportService({
    recordRepository,
    reportService,
    csvExporter,
    pdfExporter
  });

  const controllers = {
    authController: new AuthController({ authService, config }),
    accountController: new AccountController({ accountService }),
    categoryController: new CategoryController({ categoryService }),
    recordController: new RecordController({ recordService }),
    budgetController: new BudgetController({ budgetService, config }),
    reportController: new ReportController({ reportService }),
    exportController: new ExportController({ exportService })
  };

  const middlewares = {
    rateLimiter: createRateLimiter(config),
    sessionAuth: createSessionAuth({ sessionStore, userRepository, config }),
    csrfProtection: createCsrfProtection()
  };

  async function healthHandler(req, res) {
    try {
      await pool.query('SELECT 1');
      return res.status(200).json({
        status: 'ok',
        db: 'connected',
        appDate: getCurrentAppDate(config.appTimezone)
      });
    } catch {
      return res.status(503).json({
        status: 'error',
        db: 'disconnected'
      });
    }
  }

  const app = express();
  app.locals.pool = pool;
  app.locals.config = config;
  app.locals.emailService = emailService;

  app.set('trust proxy', config.trustProxy);

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:'],
          connectSrc: ["'self'"],
          fontSrc: ["'self'", 'data:'],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
          frameAncestors: ["'none'"],
          upgradeInsecureRequests: config.cookieSecure ? [] : null
        }
      }
    })
  );

  app.use(cookieParser());
  app.use(express.json({ limit: '1mb' }));

  const currentDir = import.meta.dirname;
  // Serve Chart.js locally so the browser's self-only script policy permits it.
  const chartJsPath = path.resolve(currentDir, '../node_modules/chart.js/dist/chart.umd.js');
  app.get('/vendor/chart.umd.js', (req, res) => res.sendFile(chartJsPath));

  const publicDir = path.resolve(currentDir, 'public');
  app.use(express.static(publicDir));

  app.use(
    '/api/v1',
    createApiRouter({
      controllers,
      middlewares,
      healthHandler
    })
  );

  app.use('/api/{*splat}', notFoundHandler);

  // Browser routes share the SPA shell; API paths must retain JSON error responses.
  const indexHtmlPath = path.join(publicDir, 'index.html');
  app.get('/{*splat}', (req, res, next) => {
    if (req.path.startsWith('/api/') || req.path === '/api') {
      return next();
    }
    if (fs.existsSync(indexHtmlPath) && req.accepts('html')) {
      return res.sendFile(indexHtmlPath);
    }
    return next();
  });

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
