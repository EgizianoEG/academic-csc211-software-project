/** Validates account API inputs, invokes AccountService and returns account responses. */

import { ValidationError, NotFoundError } from '../../domain/errors.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function assertValidAccountId(accountId) {
  if (typeof accountId !== 'string' || !UUID_REGEX.test(accountId)) {
    throw new NotFoundError('Account not found.');
  }
}

export class AccountController {
  /**
   * @param {{ accountService: object }} deps
   */
  constructor({ accountService }) {
    this.accountService = accountService;
  }

  /**
   * @param {import('express').Request} req
   * @param {import('express').Response} res
   */
  async list(req, res) {
    const rawInclude = req.query && req.query.includeArchived;
    const includeArchived =
      rawInclude === undefined || rawInclude === null
        ? true
        : String(rawInclude).toLowerCase() !== 'false';

    const result = await this.accountService.list(req.user.userId, {
      includeArchived
    });
    res.status(200).json(result);
  }

  /**
   * @param {import('express').Request} req
   * @param {import('express').Response} res
   */
  async create(req, res) {
    const body = req.validatedBody || req.body || {};
    const account = await this.accountService.create(req.user.userId, {
      name: body.name,
      type: body.type,
      openingBalance: body.openingBalance
    });
    res.status(201).json({ account });
  }

  /**
   * @param {import('express').Request} req
   * @param {import('express').Response} res
   */
  async update(req, res) {
    assertValidAccountId(req.params.accountId);
    const body = req.validatedBody || req.body || {};
    const account = await this.accountService.update(
      req.user.userId,
      req.params.accountId,
      {
        name: body.name,
        type: body.type
      }
    );
    res.status(200).json({ account });
  }

  /**
   * @param {import('express').Request} req
   * @param {import('express').Response} res
   */
  async archive(req, res) {
    assertValidAccountId(req.params.accountId);
    const body = req.validatedBody || req.body || {};
    const account = await this.accountService.setArchived(
      req.user.userId,
      req.params.accountId,
      body.archived
    );
    res.status(200).json({ account });
  }

  /**
   * @param {import('express').Request} req
   * @param {import('express').Response} res
   */
  async delete(req, res) {
    assertValidAccountId(req.params.accountId);
    const body = req.validatedBody || req.body || {};
    if (body.confirm !== true) {
      throw new ValidationError('Deletion confirmation is required.', {
        details: [
          {
            field: 'confirm',
            message: 'You must confirm before deleting an account.'
          }
        ]
      });
    }

    await this.accountService.delete(req.user.userId, req.params.accountId);
    res.status(200).json({ message: 'Account deleted successfully.' });
  }
}
