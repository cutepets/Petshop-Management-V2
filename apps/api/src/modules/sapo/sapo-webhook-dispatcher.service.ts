import { Injectable, Logger } from '@nestjs/common'
import { SapoToCanonicalMapper } from './sapo.mapper.js'
import { SapoService } from './sapo.service.js'
import { SapoSyncService } from './sapo-sync.service.js'

interface DispatchInput {
  eventId: string
  topic: string
  payload: Record<string, any>
}

@Injectable()
export class SapoWebhookDispatcherService {
  private readonly logger = new Logger(SapoWebhookDispatcherService.name)

  constructor(
    private readonly sapoService: SapoService,
    private readonly sapoSyncService: SapoSyncService,
  ) {}

  async dispatch(input: DispatchInput) {
    try {
      if (input.topic.startsWith('products/')) {
        await this.dispatchProduct(input)
      } else if (input.topic.startsWith('orders/')) {
        await this.dispatchOrder(input)
      } else if (this.isInventoryTopic(input.topic)) {
        await this.dispatchInventory(input)
      } else {
        this.logger.debug(`Skipping unsupported Sapo webhook topic: ${input.topic}`)
      }

      await this.sapoSyncService.markSyncEventProcessed(input.eventId)
    } catch (error: any) {
      await this.sapoSyncService.markSyncEventFailed(input.eventId, error?.message ?? 'Unknown Sapo webhook error')
      throw error
    }
  }

  private async dispatchProduct(input: DispatchInput) {
    const productId = this.pickId(input.payload, ['id', 'product_id'])
    if (!productId) return
    const product = await this.sapoService.getProduct(productId)
    await this.sapoSyncService.importCatalogProduct(SapoToCanonicalMapper.productToCatalog(product))
  }

  private async dispatchOrder(input: DispatchInput) {
    const orderId = this.pickId(input.payload, ['id', 'order_id'])
    if (!orderId) return
    const order = await this.sapoService.getOrder(orderId)
    await this.sapoSyncService.recordOrderMirror(SapoToCanonicalMapper.orderToCommerce(order))
  }

  private async dispatchInventory(input: DispatchInput) {
    const productId = this.pickId(input.payload, ['product_id', 'productId'])
    if (!productId) return
    const product = await this.sapoService.getProduct(productId)
    await this.sapoSyncService.importCatalogProduct(SapoToCanonicalMapper.productToCatalog(product))
  }

  private isInventoryTopic(topic: string) {
    return topic.startsWith('inventories/') || topic.startsWith('inventory/') || topic.startsWith('stock/')
  }

  private pickId(payload: Record<string, any>, keys: string[]) {
    for (const key of keys) {
      if (payload[key] !== undefined && payload[key] !== null && payload[key] !== '') {
        return payload[key]
      }
    }
    return null
  }
}
