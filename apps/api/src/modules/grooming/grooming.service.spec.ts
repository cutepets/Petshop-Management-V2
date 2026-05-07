import { GroomingService } from './grooming.service'

describe('GroomingService', () => {
    let service: GroomingService
    let db: any

    beforeEach(() => {
        db = {
            groomingSession: {
                count: jest.fn(),
            },
        }
        service = new GroomingService(db)
    })

    describe('mergeBranchScope', () => {
        it('should properly merge branch scope', () => {
            const scope = (service as any).mergeBranchScope({ someCondition: true }, { isGlobalAdmin: true })
            expect(scope).toEqual({ "branchId": { "in": [] }, "someCondition": true })
        })
    })

    describe('generateSessionCode', () => {
        it('should generate code using YYMM branch prefix and sequence', async () => {
            const mockDate = new Date('2026-04-16T12:00:00Z')
            db.groomingSession.count.mockResolvedValue(4)

            const code = await (service as any).generateSessionCode(mockDate, 'TH')
            expect(code).toBe('S2604TH005')

            db.groomingSession.count.mockResolvedValue(0)
            const code2 = await (service as any).generateSessionCode(mockDate, 'TH')
            expect(code2).toBe('S2604TH001')
        })
    })

    describe('removeCancelledGroomingSessionFromOrder', () => {
        it('removes linked grooming items and recalculates the remaining order', async () => {
            const tx = {
                order: {
                    findUnique: jest.fn().mockResolvedValue({
                        id: 'order-1',
                        discount: 10_000,
                        shippingFee: 0,
                        paidAmount: 100_000,
                        items: [
                            { id: 'item-hotel', subtotal: 35_000, hotelStayId: 'stay-1' },
                            { id: 'item-spa', subtotal: 160_000, groomingSessionId: 'session-1' },
                            { id: 'item-extra', subtotal: 40_000 },
                        ],
                    }),
                    update: jest.fn(),
                },
                orderItem: {
                    deleteMany: jest.fn(),
                },
            };

            await (service as any).removeCancelledGroomingSessionFromOrder(tx, 'order-1', 'session-1');

            expect(tx.orderItem.deleteMany).toHaveBeenCalledWith({
                where: { id: { in: ['item-spa'] } },
            });
            expect(tx.order.update).toHaveBeenCalledWith({
                where: { id: 'order-1' },
                data: {
                    subtotal: 75_000,
                    total: 65_000,
                    remainingAmount: 0,
                    paymentStatus: 'PAID',
                },
            });
        })
    })
})
