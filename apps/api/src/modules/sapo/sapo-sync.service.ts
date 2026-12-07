import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service.js';
import type {
  CanonicalCatalogImport,
  CanonicalLocation,
  CanonicalOrderImport,
} from './sapo.types.js';

const PROVIDER = 'SAPO';

type DbClient = Record<string, any>;

@Injectable()
export class SapoSyncService {
  constructor(private readonly db: DatabaseService) {}

  async getConnection(workspaceId: string) {
    return (this.db as DbClient)['externalConnection'].findFirst({
      where: {
        workspaceId: this.requireWorkspaceId(workspaceId),
        provider: PROVIDER,
        isActive: true,
      },
      orderBy: { updatedAt: 'desc' },
    });
  }

  async findConnectionForTenant(tenantDomain: string) {
    const connections = await (this.db as DbClient)['externalConnection'].findMany({
      where: { provider: PROVIDER, tenantDomain, isActive: true },
      take: 2,
    });
    return connections.length === 1 ? connections[0] : null;
  }

  async findConnectionByGatewaySecret(secret: string) {
    if (!secret.trim()) return null;
    const connections = await (this.db as DbClient)['externalConnection'].findMany({
      where: { provider: PROVIDER, isActive: true },
      select: { id: true, workspaceId: true, metadata: true },
    });
    return (
      connections.find((connection: any) => {
        const metadata = this.asRecord(connection.metadata);
        const gateway = this.asRecord(metadata.gateway);
        return gateway.forwardSecret === secret;
      }) ?? null
    );
  }

  async getGatewayForwardSecret(workspaceId: string) {
    const connection = await this.getConnection(workspaceId);
    const metadata = this.asRecord(connection?.metadata);
    const gateway = this.asRecord(metadata.gateway);
    return typeof gateway.forwardSecret === 'string' ? gateway.forwardSecret : '';
  }

  async upsertConnection(input: {
    workspaceId: string;
    tenantDomain: string;
    mode: 'INDEPENDENT' | 'SAPO_LINKED';
    accessTokenEnc?: string | null;
    refreshTokenEnc?: string | null;
    scopes?: string[];
    metadata?: Record<string, unknown>;
  }) {
    return this.db.$transaction(async (tx) => {
      const scopes = input.scopes?.join(' ') ?? null;

      return (tx as DbClient)['externalConnection'].upsert({
        where: {
          workspaceId_provider_tenantDomain: {
            workspaceId: this.requireWorkspaceId(input.workspaceId),
            provider: PROVIDER,
            tenantDomain: input.tenantDomain,
          },
        },
        create: {
          workspaceId: this.requireWorkspaceId(input.workspaceId),
          provider: PROVIDER,
          tenantDomain: input.tenantDomain,
          accessTokenEnc: input.accessTokenEnc ?? null,
          refreshTokenEnc: input.refreshTokenEnc ?? null,
          scopes,
          mode: input.mode,
          isActive: true,
          metadata: input.metadata ?? null,
        },
        update: {
          accessTokenEnc: input.accessTokenEnc ?? undefined,
          refreshTokenEnc: input.refreshTokenEnc ?? undefined,
          scopes,
          mode: input.mode,
          isActive: true,
          metadata: input.metadata ?? undefined,
        },
      });
    });
  }

  buildGatewayMetadata(input: {
    gatewayBaseUrl: string;
    subdomain: string;
    locationId?: string;
    webhookUrl: string;
    forwardUrl: string;
    forwardSecret?: string;
    topics?: string[];
    retentionDays?: number;
    concurrency?: number;
    rateDelayMs?: number;
    maxBatchSize?: number;
    hasAccessToken?: boolean;
    hasSecretKey?: boolean;
  }) {
    return {
      gateway: {
        gatewayBaseUrl: input.gatewayBaseUrl,
        subdomain: input.subdomain,
        locationId: input.locationId ?? null,
        webhookUrl: input.webhookUrl,
        forwardUrl: input.forwardUrl,
        forwardSecret: input.forwardSecret,
        topics: input.topics ?? [],
        retentionDays: input.retentionDays ?? null,
        concurrency: input.concurrency ?? null,
        rateDelayMs: input.rateDelayMs ?? null,
        maxBatchSize: input.maxBatchSize ?? null,
        hasAccessToken: Boolean(input.hasAccessToken),
        hasSecretKey: Boolean(input.hasSecretKey),
        configuredAt: new Date().toISOString(),
      },
    };
  }

  async importLocation(location: CanonicalLocation, workspaceId: string) {
    const scopedWorkspaceId = this.requireWorkspaceId(workspaceId);
    return this.db.$transaction(async (tx) => {
      const branch = await (tx as DbClient)['branch'].upsert({
        where: { workspaceId_code: { workspaceId: scopedWorkspaceId, code: location.code } },
        create: {
          workspaceId: scopedWorkspaceId,
          code: location.code,
          name: location.name,
          address: location.address,
          phone: location.phone,
          isActive: location.isActive,
          description: 'Imported from Sapo',
        },
        update: {
          name: location.name,
          address: location.address,
          phone: location.phone,
          isActive: location.isActive,
        },
      });

      await this.upsertEntityMap(
        tx,
        scopedWorkspaceId,
        'LOCATION',
        location.externalId,
        branch.id,
        1,
      );
      return branch;
    });
  }

  async importCatalogProduct(catalog: CanonicalCatalogImport, workspaceId: string) {
    const scopedWorkspaceId = this.requireWorkspaceId(workspaceId);
    return this.db.$transaction(async (tx) => {
      const productMap = await this.findEntityMap(
        tx,
        scopedWorkspaceId,
        'PRODUCT',
        catalog.product.externalId,
      );
      const firstVariant = catalog.variants[0];
      const productData = {
        name: catalog.product.name,
        sku: firstVariant?.sku ?? null,
        barcode: firstVariant?.barcode ?? null,
        category: catalog.product.category,
        brand: catalog.product.brand,
        description: catalog.product.description,
        price: firstVariant?.price ?? 0,
        costPrice: firstVariant?.costPrice ?? null,
        unit: firstVariant?.unit ?? 'cai',
        image: catalog.product.imageUrl,
        isActive: catalog.product.isActive,
        tags: catalog.product.tags.join(', '),
        attributes: JSON.stringify(catalog.product.metadata),
      };
      const product = productMap
        ? await (tx as DbClient)['product'].update({
            where: { id: productMap.localId },
            data: productData,
          })
        : await (tx as DbClient)['product'].create({
            data: { ...productData, workspaceId: scopedWorkspaceId },
          });

      await this.upsertEntityMap(
        tx,
        scopedWorkspaceId,
        'PRODUCT',
        catalog.product.externalId,
        product.id,
        1,
      );

      const importedVariants = [];
      for (const variant of catalog.variants) {
        const variantMap = await this.findEntityMap(
          tx,
          scopedWorkspaceId,
          'VARIANT',
          variant.externalId,
        );
        const variantData = {
          productId: product.id,
          name: variant.name,
          variantLabel: variant.variantLabel,
          unitLabel: variant.unit,
          sku: variant.sku,
          barcode: variant.barcode,
          price: variant.price,
          costPrice: variant.costPrice,
          image: catalog.product.imageUrl,
          isActive: variant.isActive,
          conversions: JSON.stringify(variant.metadata),
        };
        const localVariant = variantMap
          ? await (tx as DbClient)['productVariant'].update({
              where: { id: variantMap.localId },
              data: variantData,
            })
          : await (tx as DbClient)['productVariant'].create({ data: variantData });

        await this.upsertEntityMap(
          tx,
          scopedWorkspaceId,
          'VARIANT',
          variant.externalId,
          localVariant.id,
          1,
        );
        importedVariants.push(localVariant);
      }

      for (const position of catalog.inventoryPositions) {
        const variantMap = await this.findEntityMap(
          tx,
          scopedWorkspaceId,
          'VARIANT',
          position.externalVariantId,
        );
        const locationMap = await this.findEntityMap(
          tx,
          scopedWorkspaceId,
          'LOCATION',
          position.externalLocationId,
        );
        if (!variantMap || !locationMap) {
          await this.createConflict(
            tx,
            scopedWorkspaceId,
            'INVENTORY',
            `${position.externalVariantId}:${position.externalLocationId}`,
            {
              reason: 'Missing variant or location map',
              position,
            },
          );
          continue;
        }

        await (tx as DbClient)['branchStock'].upsert({
          where: {
            branchId_productId_productVariantId: {
              branchId: locationMap.localId,
              productId: product.id,
              productVariantId: variantMap.localId,
            },
          },
          create: {
            branchId: locationMap.localId,
            productId: product.id,
            productVariantId: variantMap.localId,
            stock: position.onHand,
            reservedStock: position.committed,
          },
          update: {
            stock: position.onHand,
            reservedStock: position.committed,
          },
        });
      }

      return { product, variants: importedVariants };
    });
  }

  async recordOrderMirror(orderImport: CanonicalOrderImport, workspaceId: string) {
    const scopedWorkspaceId = this.requireWorkspaceId(workspaceId);
    return this.db.$transaction(async (tx) => {
      const existing = await this.findEntityMap(
        tx,
        scopedWorkspaceId,
        'ORDER',
        orderImport.order.externalId,
      );
      const locationMap = orderImport.order.externalLocationId
        ? await this.findEntityMap(
            tx,
            scopedWorkspaceId,
            'LOCATION',
            orderImport.order.externalLocationId,
          )
        : null;
      if (orderImport.order.externalLocationId && !locationMap) {
        await this.createConflict(tx, scopedWorkspaceId, 'ORDER', orderImport.order.externalId, {
          reason: 'Missing location map',
          externalLocationId: orderImport.order.externalLocationId,
        });
      }
      const orderData = {
        orderNumber: orderImport.order.orderNumber,
        customerName: orderImport.order.customerName,
        branchId: locationMap?.localId ?? null,
        status: orderImport.order.status,
        paymentStatus: this.toLocalPaymentStatus(orderImport.order.paymentStatus),
        subtotal: orderImport.order.subtotal,
        discount: orderImport.order.discount,
        shippingFee: orderImport.order.shippingFee,
        total: orderImport.order.total,
        paidAmount: orderImport.order.paidAmount,
        remainingAmount: orderImport.order.remainingAmount,
        notes: orderImport.order.notes,
        completedAt:
          orderImport.order.status === 'COMPLETED' ? orderImport.order.processedAt : null,
      };
      const order = existing
        ? await (tx as DbClient)['order'].update({
            where: { id: existing.localId },
            data: orderData,
          })
        : await (tx as DbClient)['order'].create({ data: orderData });

      await (tx as DbClient)['orderItem'].deleteMany({ where: { orderId: order.id } });

      const createdLines = [];
      for (const line of orderImport.lines) {
        const variantMap = line.externalVariantId
          ? await this.findEntityMap(tx, scopedWorkspaceId, 'VARIANT', line.externalVariantId)
          : null;
        const productMap = line.externalProductId
          ? await this.findEntityMap(tx, scopedWorkspaceId, 'PRODUCT', line.externalProductId)
          : null;

        if (!variantMap && line.externalVariantId) {
          await this.createConflict(tx, scopedWorkspaceId, 'ORDER_LINE', line.externalId, {
            reason: 'Missing product variant map',
            line,
          });
          continue;
        }

        createdLines.push(
          await (tx as DbClient)['orderItem'].create({
            data: {
              orderId: order.id,
              productId: productMap?.localId ?? null,
              productVariantId: variantMap?.localId ?? null,
              sku: line.sku,
              description: line.description,
              quantity: line.quantity,
              unitPrice: line.unitPrice,
              discountItem: line.discount,
              vatRate: line.vatRate,
              subtotal: line.subtotal,
              pricingSnapshot: line.metadata,
              type: 'PRODUCT',
            },
          }),
        );
      }

      await this.upsertEntityMap(
        tx,
        scopedWorkspaceId,
        'ORDER',
        orderImport.order.externalId,
        order.id,
        1,
      );
      return {
        localId: order.id,
        order: orderImport.order,
        lines: createdLines,
      };
    });
  }

  private toLocalPaymentStatus(status: CanonicalOrderImport['order']['paymentStatus']) {
    if (status === 'PARTIALLY_PAID') return 'PARTIAL';
    if (status === 'REFUNDED') return 'REFUNDED';
    if (status === 'PAID') return 'PAID';
    return 'UNPAID';
  }

  async recordSyncEvent(input: {
    workspaceId: string;
    externalEventId: string;
    topic: string;
    payload: unknown;
  }) {
    const workspaceId = this.requireWorkspaceId(input.workspaceId);
    const payloadText = JSON.stringify(input.payload);
    return (this.db as DbClient)['externalSyncEvent'].upsert({
      where: {
        workspaceId_provider_externalEventId: {
          workspaceId,
          provider: PROVIDER,
          externalEventId: input.externalEventId,
        },
      },
      create: {
        workspaceId,
        provider: PROVIDER,
        externalEventId: input.externalEventId,
        topic: input.topic,
        payloadHash: this.simpleHash(payloadText),
        payload: input.payload,
        status: 'RECEIVED',
      },
      update: {
        status: 'DUPLICATE',
      },
    });
  }

  async listSyncEvents(
    workspaceId: string,
    params: { status?: string; topic?: string; limit?: number } = {},
  ) {
    return (this.db as DbClient)['externalSyncEvent'].findMany({
      where: {
        workspaceId: this.requireWorkspaceId(workspaceId),
        provider: PROVIDER,
        ...(params.status ? { status: params.status } : {}),
        ...(params.topic ? { topic: params.topic } : {}),
      },
      orderBy: { receivedAt: 'desc' },
      take: params.limit ?? 100,
    });
  }

  async listConflicts(workspaceId: string, params: { status?: string; limit?: number } = {}) {
    return (this.db as DbClient)['externalSyncConflict'].findMany({
      where: {
        workspaceId: this.requireWorkspaceId(workspaceId),
        provider: PROVIDER,
        ...(params.status ? { status: params.status } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: params.limit ?? 100,
    });
  }

  async markSyncEventProcessed(workspaceId: string, externalEventId: string) {
    return (this.db as DbClient)['externalSyncEvent'].update({
      where: {
        workspaceId_provider_externalEventId: {
          workspaceId: this.requireWorkspaceId(workspaceId),
          provider: PROVIDER,
          externalEventId,
        },
      },
      data: {
        status: 'PROCESSED',
        processedAt: new Date(),
        errorMessage: null,
      },
    });
  }

  async markSyncEventFailed(workspaceId: string, externalEventId: string, errorMessage: string) {
    return (this.db as DbClient)['externalSyncEvent'].update({
      where: {
        workspaceId_provider_externalEventId: {
          workspaceId: this.requireWorkspaceId(workspaceId),
          provider: PROVIDER,
          externalEventId,
        },
      },
      data: {
        status: 'FAILED',
        errorMessage,
      },
    });
  }

  private async findEntityMap(
    tx: unknown,
    workspaceId: string,
    entityType: string,
    externalId: string,
  ) {
    return (tx as DbClient)['externalEntityMap'].findUnique({
      where: {
        workspaceId_provider_entityType_externalId: {
          workspaceId: this.requireWorkspaceId(workspaceId),
          provider: PROVIDER,
          entityType,
          externalId,
        },
      },
    });
  }

  private async upsertEntityMap(
    tx: unknown,
    workspaceId: string,
    entityType: string,
    externalId: string,
    localId: string,
    confidence: number,
  ) {
    return (tx as DbClient)['externalEntityMap'].upsert({
      where: {
        workspaceId_provider_entityType_externalId: {
          workspaceId: this.requireWorkspaceId(workspaceId),
          provider: PROVIDER,
          entityType,
          externalId,
        },
      },
      create: {
        workspaceId: this.requireWorkspaceId(workspaceId),
        provider: PROVIDER,
        entityType,
        externalId,
        localId,
        confidence,
        syncStatus: 'SYNCED',
      },
      update: {
        localId,
        confidence,
        syncStatus: 'SYNCED',
      },
    });
  }

  private async createConflict(
    tx: unknown,
    workspaceId: string,
    entityType: string,
    externalId: string,
    details: unknown,
  ) {
    return (tx as DbClient)['externalSyncConflict'].create({
      data: {
        workspaceId: this.requireWorkspaceId(workspaceId),
        provider: PROVIDER,
        entityType,
        externalId,
        reason: 'MAPPING_MISSING',
        details,
        status: 'OPEN',
      },
    });
  }

  private simpleHash(value: string): string {
    let hash = 0;
    for (let index = 0; index < value.length; index += 1) {
      hash = (hash << 5) - hash + value.charCodeAt(index);
      hash |= 0;
    }
    return String(hash);
  }

  private asRecord(value: unknown): Record<string, any> {
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return value as Record<string, any>;
    }
    return {};
  }

  private requireWorkspaceId(workspaceId: string | null | undefined): string {
    const normalized = workspaceId?.trim();
    if (!normalized) throw new Error('Workspace context is required for Sapo integration data');
    return normalized;
  }
}
