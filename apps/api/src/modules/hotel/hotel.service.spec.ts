import { HotelService } from './hotel.service'

describe('HotelService', () => {
    let service: HotelService
    let db: any

    beforeEach(() => {
        db = {
            hotelStay: {
                findFirst: jest.fn(),
                count: jest.fn(),
            },
        }
        service = new HotelService(db)
    })

    describe('Static utility methods', () => {
        it('should calculate deriveHalfDayPrice correctly', () => {
            expect((service as any).deriveHalfDayPrice(1000)).toBe(500)
        })

        it('should calculate roundCurrency correctly', () => {
            expect((service as any).roundCurrency(100.123)).toBe(100.12)
            expect((service as any).roundCurrency(100.125)).toBe(100.13)
        })
    })

    describe('generateStayCode', () => {
        it('should generate code using YYMM branch prefix and sequence', async () => {
            const mockDate = new Date('2026-04-16T12:00:00Z')
            db.hotelStay.count.mockResolvedValue(4)

            const code = await (service as any).generateStayCode(mockDate, 'TH')
            expect(code).toBe('H2604TH005')

            db.hotelStay.count.mockResolvedValue(0)
            const code2 = await (service as any).generateStayCode(mockDate, 'TH')
            expect(code2).toBe('H2604TH001')
        })
    })

    describe('removeCancelledHotelStayFromOrder', () => {
        it('removes linked hotel items and cancels the order when nothing remains', async () => {
            const tx = {
                order: {
                    findUnique: jest.fn().mockResolvedValue({
                        id: 'order-1',
                        discount: 0,
                        shippingFee: 0,
                        paidAmount: 0,
                        items: [
                            { id: 'item-hotel', subtotal: 70_000, hotelStayId: 'stay-1' },
                        ],
                    }),
                    update: jest.fn(),
                },
                orderItem: {
                    deleteMany: jest.fn(),
                },
            };

            await (service as any).removeCancelledHotelStayFromOrder(tx, 'order-1', 'stay-1');

            expect(tx.orderItem.deleteMany).toHaveBeenCalledWith({
                where: { id: { in: ['item-hotel'] } },
            });
            expect(tx.order.update).toHaveBeenCalledWith({
                where: { id: 'order-1' },
                data: {
                    status: 'CANCELLED',
                    subtotal: 0,
                    total: 0,
                    remainingAmount: 0,
                    paymentStatus: 'UNPAID',
                },
            });
        })
    })
})
