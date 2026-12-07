import {
  BadgePercent,
  Box,
  Briefcase,
  Hotel,
  LayoutDashboard,
  MonitorSmartphone,
  Package,
  PawPrint,
  PieChart,
  ReceiptText,
  Scissors,
  Settings,
  Users,
  Wallet,
} from 'lucide-react';
import type { StaffRole } from '@/hooks/useAuthorization';

export type NavItem = {
  label: string;
  shortLabel?: string;
  description?: string;
  href: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  allowedRoles?: StaffRole[];
  anyPermissions?: string[];
  moduleKey?: string;
};

export type NavGroup = {
  group: string;
  items: NavItem[];
};

export const SETTINGS_PERMISSIONS = [
  'settings.app.read',
  'settings.app.update',
  'settings.audit_log.read',
  'settings.pricing_policy.manage',
  'settings.payment.manage',
  'settings.template.manage',
  'settings.order_flow.manage',
  'settings.return_reason.manage',
  'branch.read',
];

export const NAV_GROUPS: NavGroup[] = [
  {
    group: '',
    items: [
      {
        label: 'Tổng quan',
        shortLabel: 'Tổng',
        description: 'Báo cáo nhanh & KPI',
        icon: LayoutDashboard,
        href: '/dashboard',
        anyPermissions: ['dashboard.read'],
      },
    ],
  },
  {
    group: 'Hoạt động',
    items: [
      {
        label: 'Đơn hàng',
        shortLabel: 'Bán',
        description: 'Đơn hàng & bán lẻ',
        icon: ReceiptText,
        href: '/orders',
        anyPermissions: ['order.read.all', 'order.read.assigned', 'order.create'],
      },
      {
        label: 'Spa & Grooming',
        description: 'Lịch hẹn & chăm sóc',
        icon: Scissors,
        href: '/grooming',
        anyPermissions: ['grooming.read', 'grooming.create', 'grooming.update'],
        moduleKey: 'grooming',
      },
      {
        label: 'Pet Hotel',
        description: 'Lưu trú & chuồng',
        icon: Hotel,
        href: '/hotel',
        anyPermissions: [
          'hotel.read',
          'hotel.create',
          'hotel.update',
          'hotel.checkin',
          'hotel.checkout',
        ],
        moduleKey: 'hotel',
      },
      {
        label: 'Sổ quỹ',
        description: 'Thu chi & dòng tiền',
        icon: Wallet,
        href: '/finance',
        anyPermissions: ['report.cashbook'],
      },
      {
        label: 'Báo cáo',
        description: 'Doanh thu & lợi nhuận',
        icon: PieChart,
        href: '/reports',
        anyPermissions: [
          'report.sales',
          'report.inventory',
          'report.purchase',
          'report.profit',
          'report.customer',
          'report.debt',
          'report.cashbook',
        ],
      },
    ],
  },
  {
    group: 'Quản lý',
    items: [
      {
        label: 'Sản phẩm',
        shortLabel: 'Hàng',
        description: 'Danh mục & giá bán',
        icon: Package,
        href: '/products',
        anyPermissions: ['product.read', 'product.create', 'product.update'],
      },
      {
        label: 'Thiết bị',
        description: 'Tài sản & quét mã',
        icon: MonitorSmartphone,
        href: '/equipment',
        anyPermissions: [
          'equipment.read',
          'equipment.create',
          'equipment.update',
          'equipment.scan',
        ],
        moduleKey: 'equipment',
      },
      {
        label: 'Nhập hàng',
        description: 'Phiếu nhập & tồn kho',
        icon: Box,
        href: '/inventory/receipts',
        anyPermissions: [
          'stock_receipt.read',
          'stock_receipt.create',
          'stock_receipt.update',
          'stock_receipt.pay',
          'stock_receipt.receive',
        ],
      },
      {
        label: 'Khách hàng',
        description: 'CRM & tích điểm',
        icon: Users,
        href: '/customers',
        anyPermissions: ['customer.read.all', 'customer.read.assigned', 'customer.create'],
      },
      {
        label: 'Khuyến mãi',
        description: 'Voucher & ưu đãi',
        icon: BadgePercent,
        href: '/promotions',
        anyPermissions: ['promotions.read', 'promotions.manage', 'promotions.voucher.manage'],
        moduleKey: 'promotions',
      },
      {
        label: 'Thú cưng',
        description: 'Hồ sơ & tiêm phòng',
        icon: PawPrint,
        href: '/pets',
        anyPermissions: ['pet.read', 'pet.create', 'pet.update'],
        moduleKey: 'pet',
      },
    ],
  },
  {
    group: 'Nhân sự',
    items: [
      {
        label: 'Nhân viên',
        description: 'Tài khoản & phân quyền',
        icon: Briefcase,
        href: '/staff',
        anyPermissions: ['staff.read', 'staff.create', 'staff.update', 'role.read'],
      },
    ],
  },
];

export const SETTINGS_NAV_ITEM: NavItem = {
  label: 'Cài đặt',
  description: 'Hệ thống & chi nhánh',
  icon: Settings,
  href: '/settings',
  anyPermissions: SETTINGS_PERMISSIONS,
};

export function canAccessNavItem(
  item: NavItem,
  opts: {
    hasRole: (roles: StaffRole[]) => boolean;
    hasAnyPermission: (permissions: string[]) => boolean;
    isModuleActive: (moduleKey: string) => boolean;
  },
): boolean {
  if (item.moduleKey && !opts.isModuleActive(item.moduleKey)) return false;

  const hasRoleCheck = item.allowedRoles?.length ? opts.hasRole(item.allowedRoles) : false;
  const hasPermCheck = item.anyPermissions?.length
    ? opts.hasAnyPermission(item.anyPermissions)
    : false;

  if (!item.allowedRoles?.length && !item.anyPermissions?.length) return true;
  if (item.allowedRoles?.length && !item.anyPermissions?.length) return hasRoleCheck;
  if (!item.allowedRoles?.length && item.anyPermissions?.length) return hasPermCheck;

  return hasRoleCheck || hasPermCheck;
}
