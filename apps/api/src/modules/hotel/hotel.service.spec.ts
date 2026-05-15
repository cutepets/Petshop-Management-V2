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

    describe('updateStay cancellation', () => {
        it('cancels the stay, removes linked order items, and does not rebuild pricing', async () => {
            const stay = {
                id: 'stay-1',
                stayCode: 'H2605TH001',
                status: 'CHECKED_IN',
                branchId: 'branch-1',
                orderId: 'order-1',
                petId: 'pet-1',
                petName: 'momo',
                pet: { id: 'pet-1', species: 'Mèo', weight: 6, customer: null },
                customer: null,
                checkIn: new Date('2026-05-07T00:43:00.000Z'),
                checkedInAt: new Date('2026-05-07T00:43:00.000Z'),
                checkOut: null,
                checkOutActual: null,
                estimatedCheckOut: null,
                promotion: 0,
                surcharge: 0,
                totalPrice: 70_000,
                dailyRate: 70_000,
                chargeLines: [],
                adjustments: [],
                orderItems: [{ id: 'item-hotel' }],
            }
            const tx = {
                hotelStay: {
                    update: jest.fn().mockResolvedValue({ ...stay, status: 'CANCELLED' }),
                    findUniqueOrThrow: jest.fn().mockResolvedValue({ ...stay, status: 'CANCELLED', cancelledAt: new Date('2026-05-07T01:00:00.000Z') }),
                },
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
                hotelStayTimeline: {
                    create: jest.fn(),
                },
            }
            db = {
                $transaction: jest.fn((callback) => callback(tx)),
                hotelStay: {
                    findFirst: jest.fn().mockResolvedValue(stay),
                },
                activityLog: {
                    create: jest.fn(),
                },
            }
            service = new HotelService(db)
            const pricingSpy = jest
                .spyOn(service as any, 'buildHotelPricingPreview')
                .mockRejectedValue(new Error('pricing should not run for cancellation'))

            const result = await service.updateStay(
                'stay-1',
                { status: 'CANCELLED', notes: 'Khách đổi lich' } as any,
                { userId: 'staff-1', authorizedBranchIds: ['branch-1'] } as any,
            )

            expect(result.status).toBe('CANCELLED')
            expect(pricingSpy).not.toHaveBeenCalled()
            expect(tx.orderItem.deleteMany).toHaveBeenCalledWith({
                where: { id: { in: ['item-hotel'] } },
            })
            expect(tx.order.update).toHaveBeenCalledWith({
                where: { id: 'order-1' },
                data: {
                    status: 'CANCELLED',
                    subtotal: 0,
                    total: 0,
                    remainingAmount: 0,
                    paymentStatus: 'UNPAID',
                },
            })
            expect(db.activityLog.create).toHaveBeenCalledWith({
                data: expect.objectContaining({
                    action: 'HOTEL_STAY_CANCELLED',
                    details: expect.objectContaining({
                        note: 'Khách đổi lich',
                    }),
                }),
            })
        })
    })
})
