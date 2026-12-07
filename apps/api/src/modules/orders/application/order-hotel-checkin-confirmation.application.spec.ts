import { applyHotelCheckInConfirmationToItems } from './order-hotel-checkin-confirmation.application.js';

describe('applyHotelCheckInConfirmationToItems', () => {
  it('adds required hotel dates without defaulting estimated checkout', () => {
    const result = applyHotelCheckInConfirmationToItems(
      [
        {
          type: 'hotel',
          petId: 'pet-1',
          quantity: 2,
          description: 'Hotel lưu trú - Chó',
        },
      ],
      {
        checkedInAt: '2026-05-02T08:15:00.000Z',
        depositAmount: 200_000,
        paymentMethod: 'CASH',
        petAssignments: [
          {
            petId: 'pet-1',
            slotIndex: 4,
            accessories: 'Lồng',
            notes: 'Theo dõi thêm',
          },
        ],
      },
    );

    expect((result[0] as any).hotelDetails).toEqual(
      expect.objectContaining({
        petId: 'pet-1',
        checkIn: '2026-05-02T08:15:00.000Z',
        checkInDate: '2026-05-02T08:15:00.000Z',
        checkOut: '2026-05-04T08:15:00.000Z',
        checkOutDate: '2026-05-04T08:15:00.000Z',
        checkInNow: true,
        checkedInAt: '2026-05-02T08:15:00.000Z',
        slotIndex: 4,
        accessories: 'Lồng',
        notes: 'Theo dõi thêm',
      }),
    );
    expect((result[0] as any).hotelDetails).not.toHaveProperty('estimatedCheckOut');
  });

  it('keeps a shared estimated checkout for every confirmed hotel pet', () => {
    const result = applyHotelCheckInConfirmationToItems(
      [
        { type: 'hotel', petId: 'pet-1', quantity: 1 },
        { type: 'hotel', petId: 'pet-2', quantity: 1 },
      ],
      {
        checkedInAt: '2026-05-02T08:15:00.000Z',
        depositAmount: 400_000,
        paymentMethod: 'CASH',
        petAssignments: [
          { petId: 'pet-1', slotIndex: 1, estimatedCheckOut: '2026-05-03T10:00:00.000Z' },
          { petId: 'pet-2', slotIndex: 2, estimatedCheckOut: '2026-05-03T10:00:00.000Z' },
        ],
      },
    );

    expect(result.map((item) => (item as any).hotelDetails?.estimatedCheckOut)).toEqual([
      '2026-05-03T10:00:00.000Z',
      '2026-05-03T10:00:00.000Z',
    ]);
    expect(result.map((item) => (item as any).hotelDetails?.slotIndex)).toEqual([1, 2]);
  });
});
