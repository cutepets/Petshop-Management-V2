import {
  calculateFixedComboAvailability,
  calculateFixedComboAvailabilityByBranch,
} from './combo-availability';

describe('calculateFixedComboAvailability', () => {
  it('uses the most constrained component as the combo stock limit', () => {
    const result = calculateFixedComboAvailability([
      { key: 'A', name: 'Product A', quantityPerCombo: 1, stock: 90 },
      { key: 'B', name: 'Product B', quantityPerCombo: 2, stock: 10 },
      { key: 'C', name: 'Product C', quantityPerCombo: 3, stock: 40 },
    ]);

    expect(result.availableCombos).toBe(5);
    expect(result.limitingComponent?.key).toBe('B');
    expect(result.components.map((component) => component.capacity)).toEqual([90, 5, 13]);
  });

  it('subtracts reserved stock before calculating capacity', () => {
    const result = calculateFixedComboAvailability([
      { key: 'A', name: 'Product A', quantityPerCombo: 1, stock: 10, reservedStock: 3 },
      { key: 'B', name: 'Product B', quantityPerCombo: 2, stock: 10, reservedStock: 1 },
    ]);

    expect(result.availableCombos).toBe(4);
    expect(result.components.at(0)?.availableStock).toBe(7);
    expect(result.components.at(1)?.availableStock).toBe(9);
  });

  it('returns zero when a component is out of stock', () => {
    const result = calculateFixedComboAvailability([
      { key: 'A', name: 'Product A', quantityPerCombo: 1, stock: 0 },
    ]);

    expect(result.availableCombos).toBe(0);
    expect(result.limitingComponent?.key).toBe('A');
  });

  it('rejects invalid recipe quantities', () => {
    expect(() =>
      calculateFixedComboAvailability([
        { key: 'A', name: 'Product A', quantityPerCombo: 0, stock: 10 },
      ]),
    ).toThrow('quantityPerCombo must be a positive integer');
  });

  it('does not pool component stock across branches', () => {
    const result = calculateFixedComboAvailabilityByBranch([
      {
        branchId: 'branch-a',
        components: [
          { key: 'A', name: 'Product A', quantityPerCombo: 1, stock: 10 },
          { key: 'B', name: 'Product B', quantityPerCombo: 1, stock: 0 },
        ],
      },
      {
        branchId: 'branch-b',
        components: [
          { key: 'A', name: 'Product A', quantityPerCombo: 1, stock: 0 },
          { key: 'B', name: 'Product B', quantityPerCombo: 1, stock: 10 },
        ],
      },
    ]);

    expect(result.onHandCombos).toBe(0);
    expect(result.availableCombos).toBe(0);
    expect(result.branches.map((branch) => branch.availableCombos)).toEqual([0, 0]);
  });
});
