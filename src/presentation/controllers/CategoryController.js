/** Adapts category HTTP requests to CategoryService, including category reassignment during deletion. */

import { ValidationError, NotFoundError } from '../../domain/errors.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function assertValidCategoryId(categoryId) {
  if (typeof categoryId !== 'string' || !UUID_REGEX.test(categoryId)) {
    throw new NotFoundError('Category not found.');
  }
}

export class CategoryController {
  /**
   * @param {{ categoryService: object }} deps
   */
  constructor({ categoryService }) {
    this.categoryService = categoryService;
  }

  /**
   * @param {import('express').Request} req
   * @param {import('express').Response} res
   */
  async list(req, res) {
    const categories = await this.categoryService.list(req.user.userId);
    res.status(200).json({ categories });
  }

  /**
   * @param {import('express').Request} req
   * @param {import('express').Response} res
   */
  async create(req, res) {
    const body = req.validatedBody || req.body || {};
    const category = await this.categoryService.create(req.user.userId, {
      name: body.name,
      type: body.type
    });
    res.status(201).json({ category });
  }

  /**
   * @param {import('express').Request} req
   * @param {import('express').Response} res
   */
  async rename(req, res) {
    assertValidCategoryId(req.params.categoryId);
    const body = req.validatedBody || req.body || {};
    const category = await this.categoryService.rename(
      req.user.userId,
      req.params.categoryId,
      body.name
    );
    res.status(200).json({ category });
  }

  /**
   * @param {import('express').Request} req
   * @param {import('express').Response} res
   */
  async delete(req, res) {
    assertValidCategoryId(req.params.categoryId);
    const body = req.validatedBody || req.body || {};
    if (body.confirm !== true) {
      throw new ValidationError('Deletion confirmation is required.', {
        details: [
          {
            field: 'confirm',
            message: 'You must confirm before deleting a category.'
          }
        ]
      });
    }

    const rawTarget = body.targetCategoryId ?? body.reassignToCategoryId;
    let reassignToCategoryId = null;
    if (rawTarget !== undefined && rawTarget !== null && rawTarget !== '') {
      if (typeof rawTarget !== 'string' || !UUID_REGEX.test(rawTarget.trim())) {
        throw new ValidationError('Replacement category ID must be a valid UUID.', {
          details: [
            {
              field: 'targetCategoryId',
              message: 'Replacement category ID must be a valid UUID.'
            }
          ]
        });
      }
      reassignToCategoryId = rawTarget.trim();
    }

    const result = await this.categoryService.deleteAndReassign(
      req.user.userId,
      req.params.categoryId,
      reassignToCategoryId
    );
    res.status(200).json({
      message: 'Category deleted successfully.',
      reassignedCount: result.reassignedCount
    });
  }
}
