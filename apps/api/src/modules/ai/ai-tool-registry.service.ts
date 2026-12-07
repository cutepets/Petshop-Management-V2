import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import type { AiToolDefinition } from '@petshop/shared';
import { CustomerService } from '../customer/customer.service.js';
import { InventoryService } from '../inventory/inventory.service.js';
import { OrdersService } from '../orders/orders.service.js';
import { ReportsService } from '../reports/reports.service.js';
import {
  PET_READ_MODEL,
  type IPetReadModel,
} from '../pet/application/ports/pet-read-model.port.js';
import { PET_REPOSITORY, type IPetRepository } from '../pet/domain/ports/pet.repository.js';
import { Inject } from '@nestjs/common';
import type {
  AiActor,
  AiToolContext,
  AiToolHandler,
  AiToolResult,
  RegisteredAiTool,
} from './ai-tools.types.js';
import { DiagnosticsService } from './diagnostics.service.js';
import { hasAnyActorPermission } from '../../common/security/permission-policy.util.js';

const now = () => new Date().toISOString();
const evidence = (source: string, ref?: string) => [{ source, ref, timestamp: now() }];
const result = (
  findings: unknown[],
  source: string,
  summary: string,
  recommendedActions: string[] = [],
): AiToolResult => ({
  status: findings.length ? 'ok' : 'empty',
  summary,
  findings,
  evidence: evidence(source),
  recommendedActions,
});

const stringInput = (input: Record<string, unknown>, key: string, required = false) => {
  const value = input[key];
  if (value === undefined || value === null || value === '') {
    if (required) throw new BadRequestException(`${key} is required`);
    return undefined;
  }
  if (typeof value !== 'string') throw new BadRequestException(`${key} must be a string`);
  return value.trim();
};

const pageInput = (input: Record<string, unknown>) => {
  const page = Number(input.page ?? 1);
  const limit = Number(input.limit ?? 10);
  if (!Number.isInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || limit > 50) {
    throw new BadRequestException('page must be >= 1 and limit must be between 1 and 50');
  }
  return { page, limit };
};

@Injectable()
export class AiToolRegistryService {
  private readonly tools = new Map<string, RegisteredAiTool>();

  constructor(
    private readonly customers: CustomerService,
    private readonly inventory: InventoryService,
    private readonly orders: OrdersService,
    private readonly reports: ReportsService,
    @Inject(PET_REPOSITORY) private readonly pets: IPetRepository,
    @Inject(PET_READ_MODEL) private readonly petReadModel: IPetReadModel,
    private readonly diagnostics: DiagnosticsService,
  ) {
    this.register(
      'search_customers',
      'Search customers within the signed-in user branch scope.',
      'customer.read',
      async (input, context) => {
        const { page, limit } = pageInput(input);
        const data = await this.customers.findAll(
          { search: stringInput(input, 'search'), page, limit },
          context.actor as any,
        );
        return result(
          data.data ?? [],
          'CustomerService.findAll',
          `${data.total ?? 0} customers matched`,
          ['Review the matching customer records.'],
        );
      },
    );
    this.register(
      'search_pets',
      'Search pets within the signed-in user branch scope.',
      'pet.read',
      async (input, context) => {
        const { page, limit } = pageInput(input);
        const found = await this.pets.findAll({
          q: stringInput(input, 'search'),
          species: stringInput(input, 'species'),
          customerId: stringInput(input, 'customerId'),
          page,
          limit,
          branchIds: context.actor.authorizedBranchIds,
        });
        return result(
          found.data.map((pet: any) =>
            typeof pet.toSnapshot === 'function' ? pet.toSnapshot() : pet,
          ),
          'PetRepository.findAll',
          `${found.total} pets matched`,
        );
      },
    );
    this.register(
      'search_products',
      'Search product and variant identity. Use get_product_inventory for authoritative branch stock.',
      'inventory.read',
      async (input, context) => {
        const { page, limit } = pageInput(input);
        const data = await this.inventory.findAllProducts(
          {
            search: stringInput(input, 'search'),
            category: stringInput(input, 'category'),
            branchId: stringInput(input, 'branchId'),
            page,
            limit,
          } as any,
          context.actor as any,
        );
        return result(
          data.data ?? [],
          'InventoryService.findAllProducts',
          `${data.total ?? 0} products matched`,
        );
      },
    );
    this.register(
      'get_product_inventory',
      'Read authoritative stock by product or variant and branch. Returns on-hand, reserved, sellable available, incoming, and minimum quantities.',
      'inventory.read',
      async (input, context) => {
        const branchIds = this.hasGlobalBranchAccess(context.actor)
          ? undefined
          : [
              ...new Set(
                [context.actor.branchId, ...(context.actor.authorizedBranchIds ?? [])].filter(
                  (value): value is string => Boolean(value),
                ),
              ),
            ];
        const data = await this.inventory.findProductsForAi(
          {
            search: stringInput(input, 'search'),
            branchId: stringInput(input, 'branchId'),
            branchName: stringInput(input, 'branchName'),
            limit: Number(input.limit ?? 50),
          },
          branchIds,
          context.actor as any,
        );
        return result(
          data.data ?? [],
          'InventoryService.findProductsForAi',
          `${data.total ?? 0} inventory rows matched`,
          ['Report the exact branch, product or variant, and distinguish onHand from available.'],
        );
      },
      {
        type: 'object',
        properties: {
          search: { type: 'string', minLength: 1 },
          branchId: { type: 'string', minLength: 1 },
          branchName: { type: 'string', minLength: 1 },
          limit: { type: 'number' },
        },
        additionalProperties: false,
      },
    );
    this.register(
      'get_order',
      'Get one order by id or order number.',
      'order.read',
      async (input, context) => {
        const id = stringInput(input, 'id', true)!;
        const data = await this.orders.findOne(id, context.actor as any);
        return result(
          data ? [data] : [],
          'OrdersService.findOne',
          data ? 'Order loaded' : 'Order not found',
        );
      },
    );
    this.register(
      'get_inventory_summary',
      'Get branch-scoped inventory health summary.',
      'report.inventory',
      async (input, context) => {
        const data = await this.reports.getInventoryHealth(
          context.actor as any,
          stringInput(input, 'branchId'),
        );
        return result(
          data.data?.items ?? [],
          'ReportsService.getInventoryHealth',
          'Inventory health summary loaded',
          ['Investigate out-of-stock or shortage findings.'],
        );
      },
    );
    this.register(
      'get_finance_summary',
      'Get branch-scoped finance transactions for a date range.',
      'report.cashbook',
      async (input, context) => {
        const data = await this.reports.findTransactions(
          {
            dateFrom: stringInput(input, 'dateFrom'),
            dateTo: stringInput(input, 'dateTo'),
            limit: 50,
            includeMeta: false,
          } as any,
          context.actor as any,
          stringInput(input, 'branchId'),
        );
        return result(data.data ?? [], 'ReportsService.findTransactions', 'Finance summary loaded');
      },
    );
    this.register(
      'run_readonly_diagnostics',
      'Run read-only application infrastructure checks without exposing tenant or synchronization records.',
      'ai.view_audit',
      async () => {
        const report = await this.diagnostics.run();
        return { ...report, status: report.status === 'ok' ? 'ok' : 'error' };
      },
    );
  }

  private register(
    name: string,
    description: string,
    permission: string,
    handler: AiToolHandler,
    inputSchema: Record<string, unknown> = { type: 'object', additionalProperties: true },
  ) {
    this.tools.set(name, { name, description, permission, riskLevel: 'low', inputSchema, handler });
  }

  private registerMutation(
    name: string,
    description: string,
    permission: string,
    properties: Record<string, unknown>,
    handler: AiToolHandler,
  ) {
    this.tools.set(name, {
      name,
      description,
      permission,
      riskLevel: 'medium',
      inputSchema: { type: 'object', properties, additionalProperties: false },
      handler,
    });
  }

  list(actor?: AiActor, allowedToolNames?: readonly string[]): AiToolDefinition[] {
    const allowed = allowedToolNames ? new Set(allowedToolNames) : undefined;
    return [...this.tools.values()]
      .filter(
        (tool) =>
          (!actor || this.hasPermission(actor, tool.permission)) &&
          (!allowed || allowed.has(tool.name)),
      )
      .map(({ handler: _handler, ...definition }) => definition);
  }

  async execute(
    name: string,
    input: Record<string, unknown>,
    context: AiToolContext,
  ): Promise<AiToolResult> {
    const tool = this.tools.get(name);
    if (!tool) throw new BadRequestException(`Unknown AI tool: ${name}`);
    if (!this.hasPermission(context.actor, tool.permission))
      throw new ForbiddenException(`Missing permission: ${tool.permission}`);
    this.validateInput(tool.inputSchema as Record<string, unknown>, input);
    return tool.handler(input, context);
  }

  private validateInput(schema: Record<string, unknown>, input: Record<string, unknown>) {
    if (!input || typeof input !== 'object' || Array.isArray(input))
      throw new BadRequestException('AI tool input must be an object');
    const properties = (schema.properties ?? {}) as Record<string, Record<string, unknown>>;
    const unknown = Object.keys(input).filter((key) => !(key in properties));
    if (schema.additionalProperties === false && unknown.length)
      throw new BadRequestException(`Unknown AI tool input: ${unknown[0]}`);

    for (const [key, definition] of Object.entries(properties)) {
      const value = input[key];
      if (value === undefined || value === null) continue;
      if (definition.type === 'string' && typeof value !== 'string')
        throw new BadRequestException(`${key} must be a string`);
      if (
        definition.type === 'string' &&
        typeof value === 'string' &&
        definition.minLength &&
        value.length < Number(definition.minLength)
      ) {
        throw new BadRequestException(`${key} must not be empty`);
      }
      if (definition.enum && !(definition.enum as unknown[]).includes(value))
        throw new BadRequestException(`${key} has an invalid value`);
    }
  }

  private hasPermission(actor: AiActor, permission: string) {
    return hasAnyActorPermission(actor, [permission]);
  }

  private hasGlobalBranchAccess(actor: AiActor) {
    return (
      actor.role === 'ADMIN' ||
      actor.role === 'SUPER_ADMIN' ||
      actor.permissions?.includes('FULL_BRANCH_ACCESS')
    );
  }

  async getPetDetail(id: string, context: AiToolContext) {
    if (!this.hasPermission(context.actor, 'pet.read'))
      throw new ForbiddenException('Missing permission: pet.read');
    return this.petReadModel.getPetDetail(id, context.actor.workspaceId);
  }
}
