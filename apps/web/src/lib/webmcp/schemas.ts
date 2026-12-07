export type DeclarativeToolField = {
  name: string;
  label: string;
  type?: 'text' | 'date' | 'select';
  required?: boolean;
  maxLength?: number;
  options?: string[];
};

export type DeclarativeToolDefinition = {
  name: string;
  description: string;
  route: string;
  fields: DeclarativeToolField[];
};

export const declarativeToolDefinitions: DeclarativeToolDefinition[] = [
  {
    name: 'search_customers',
    description: 'Tìm khách hàng theo mã, tên, số điện thoại hoặc email.',
    route: '/customers',
    fields: [{ name: 'search', label: 'Từ khóa khách hàng', maxLength: 100 }],
  },
  {
    name: 'search_pets',
    description: 'Tìm thú cưng theo tên, mã, giống hoặc chủ nuôi.',
    route: '/pets',
    fields: [{ name: 'search', label: 'Từ khóa thú cưng', maxLength: 100 }],
  },
  {
    name: 'search_products',
    description: 'Tìm sản phẩm theo mã, tên hoặc mã vạch.',
    route: '/products',
    fields: [{ name: 'search', label: 'Từ khóa sản phẩm', maxLength: 100 }],
  },
  {
    name: 'search_orders',
    description: 'Tìm đơn hàng theo mã đơn, khách hàng hoặc số điện thoại.',
    route: '/orders',
    fields: [{ name: 'search', label: 'Từ khóa đơn hàng', maxLength: 100 }],
  },
  {
    name: 'open_report',
    description: 'Mở trang báo cáo với khoảng thời gian được chọn.',
    route: '/reports',
    fields: [
      { name: 'from', label: 'Từ ngày', type: 'date' },
      { name: 'to', label: 'Đến ngày', type: 'date' },
    ],
  },
];
