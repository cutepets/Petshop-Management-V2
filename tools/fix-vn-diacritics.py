# -*- coding: utf-8 -*-
"""
Vietnamese Diacritics Fixer for Petshop_Management_V2
Scans source files, finds Vietnamese text without diacritics, and fixes them.

Usage:
  python fix-vn-diacritics.py --scan          # Scan and report only
  python fix-vn-diacritics.py --fix           # Fix files in-place
  python fix-vn-diacritics.py --fix --dry-run # Show what would change
"""

import os
import re
import sys
import json
import argparse
from pathlib import Path
from typing import Optional

# ─── Project-specific Vietnamese phrase dictionary ───────────────────
# Maps undiacritized phrases -> diacritized (project context-aware)
# Longer phrases first for greedy matching
PHRASES: dict[str, str] = {
    # Multi-word (3+)
    "Khong tim thay dong tieu de": "Không tìm thấy dòng tiêu đề",
    "Khong the luu nhap tam": "Không thể lưu nhập tạm",
    "Vui long chon khach hang": "Vui lòng chọn khách hàng",
    "Khach hang nay chua co thu cung": "Khách hàng này chưa có thú cưng",
    "Xoa vinh vien hang loat": "Xóa vĩnh viễn hàng loạt",
    "Xoa vinh vien nhan vien": "Xóa vĩnh viễn nhân viên",
    "Xoa vinh vien file upload": "Xóa vĩnh viễn file upload",
    "Xoa vinh vien nhieu file upload": "Xóa vĩnh viễn nhiều file upload",
    "Xoa toan bo du lieu he thong": "Xóa toàn bộ dữ liệu hệ thống",
    "Xoa du lieu test webhook": "Xóa dữ liệu test webhook",
    "Xoa hang loat phieu nhap": "Xóa hàng loạt phiếu nhập",
    "Xoa hang loat nha cung cap": "Xóa hàng loạt nhà cung cấp",
    "Xoa hang loat san pham": "Xóa hàng loạt sản phẩm",
    "Xoa hang loat dich vu": "Xóa hàng loạt dịch vụ",
    "Xoa hang loat phieu thu chi": "Xóa hàng loạt phiếu thu chi",
    "Xoa danh muc so quy": "Xóa danh mục sổ quỹ",
    "Xoa phuong thuc thanh toan": "Xóa phương thức thanh toán",
    "Xoa tai khoan chuyen khoan": "Xóa tài khoản chuyển khoản",
    "Khong co du lieu phu hop": "Không có dữ liệu phù hợp",
    "Khong co o SKU trong nao can set": "Không có ô SKU trống nào cần set",
    "Khong tim thay chi nhanh nao": "Không tìm thấy chi nhánh nào",
    "Hay seed he thong truoc": "Hãy seed hệ thống trước",
    "Khong the xoa anh so tiem": "Không thể xóa ảnh sổ tiêm",
    "Khong the preview file Excel": "Không thể preview file Excel",
    "Khong the nhap Excel san pham": "Không thể nhập Excel sản phẩm",
    "Khong the doc file Excel": "Không thể đọc file Excel",
    "Khong the tai anh": "Không thể tải ảnh",
    "Khong tao duoc hinh QR": "Không tạo được hình QR",
    "Khong ket noi duoc tai khoan Google": "Không kết nối được tài khoản Google",
    "Khong tim thay nguoi dung dang nhap": "Không tìm thấy người dùng đăng nhập",
    "Khong tim thay thong tin luu chuong": "Không tìm thấy thông tin lưu chuồng",
    "Da nhap Excel san pham thanh cong": "Đã nhập Excel sản phẩm thành công",
    "Da set SKU tu dong cho": "Đã set SKU tự động cho",
    "File Excel khong co du lieu hop le": "File Excel không có dữ liệu hợp lệ",
    "Dang nhap Google chua duoc cau hinh": "Đăng nhập Google chưa được cấu hình",
    "Tai khoan Google khong hop le de dang nhap": "Tài khoản Google không hợp lệ để đăng nhập",
    "Dich vu khac Hotel dang bi trung ten va khoang can": "Dịch vụ khác Hotel đang bị trùng tên và khoảng cân",
    "Dich vu phu hotel phai di kem dich vu luu tru chinh": "Dịch vụ phụ hotel phải đi kèm dịch vụ lưu trú chính",
    "Dich vu va bien the": "Dịch vụ và biến thể",
    "Dich vu cua": "Dịch vụ của",
    "khong khop nhau": "không khớp nhau",
    "khong ton tai hoac da bi xoa": "không tồn tại hoặc đã bị xóa",
    "Thanh toan mot phan cho": "Thanh toán một phần cho",
    "Thanh toan NCC cho": "Thanh toán NCC cho",
    "Thanh toan dot 1": "Thanh toán đợt 1",
    "Thanh toan dot 2": "Thanh toán đợt 2",
    "Thanh toan mot phan sau dot nhap": "Thanh toán một phần sau đợt nhập",
    "Thanh toan sau doi chieu chot thieu": "Thanh toán sau đối chiếu chốt thiếu",
    "Thanh toan nhanh mock": "Thanh toán nhanh mock",
    "Thanh toan du de giu credit": "Thanh toán đủ để giữ credit",
    "Thanh toan phieu nhap": "Thanh toán phiếu nhập",
    "Thu tien don hang": "Thu tiền đơn hàng",
    "Nhap san pham tu Excel": "Nhập sản phẩm từ Excel",
    "Nhap du hai dot, thanh toan xong": "Nhập đủ hai đợt, thanh toán xong",
    "Co nhom du lieu khong hop le": "Có nhóm dữ liệu không hợp lệ",
    "Cac nhom nay se bi bo qua khi xac nhan": "Các nhóm này sẽ bị bỏ qua khi xác nhận",
    "Hay tao hang can truoc khi luu": "Hãy tạo hàng cân trước khi lưu",
    "khong co dong gia nao hop le de luu": "không có dòng giá nào hợp lệ để lưu",
    "dang khong co hang can nao": "đang không có hàng cân nào",
    "thu cung tren he thong": "thú cưng trên hệ thống",
    "truoc khi chon thu cung": "trước khi chọn thú cưng",
    "truoc khi checkout": "trước khi checkout",
    "Dang tai du lieu": "Đang tải dữ liệu",
    "Lay branding cong khai": "Lấy branding công khai",
    "cho metadata va man dang nhap": "cho metadata và màn đăng nhập",
    "Lay trang thai cau hinh dang nhap Google": "Lấy trạng thái cấu hình đăng nhập Google",
    "Bat dau dang nhap bang Google": "Bắt đầu đăng nhập bằng Google",
    "Dang nhap Google popup code flow": "Đăng nhập Google popup code flow",
    "Xoa phuong thuc thanh toan thanh cong": "Xóa phương thức thanh toán thành công",
    "Xoa danh muc so quy thanh cong": "Xóa danh mục sổ quỹ thành công",
    "bo nho trinh duyet da day": "bộ nhớ trình duyệt đã đầy",
    "sau khi xac thuc mat khau SUPER_ADMIN": "sau khi xác thực mật khẩu SUPER_ADMIN",
    "trong hang doi giao dich ngan hang": "trong hàng đợi giao dịch ngân hàng",
    "Hay dung file export/template cua he thong": "Hãy dùng file export/template của hệ thống",
    "Vui long su dung file mau": "Vui lòng sử dụng file mẫu",
    "Dien chinh xac Ma SP": "Điền chính xác Mã SP",
    "Khong thay doi ten cot": "Không thay đổi tên cột",
    "Ma nhom SP": "Mã nhóm SP",
    "Ma san pham": "Mã sản phẩm",
    "phai giu": "phải giữ",
    "can cap nhat": "cần cập nhật",
    "co the xoa bot cot": "có thể xóa bớt cột",

    # NEW multi-word phrases from codebase scan
    "phai co it nhat": "phải có ít nhất",
    "khong ton tai": "không tồn tại",
    "khong hop le": "không hợp lệ",
    "khong the xoa": "không thể xóa",
    "Khong the xoa": "Không thể xóa",
    "khong the cap nhat": "không thể cập nhật",
    "Khong the cap nhat": "Không thể cập nhật",
    "khong the tao": "không thể tạo",
    "Khong the tao": "Không thể tạo",
    "khong tim thay": "không tìm thấy",
    "Khong tim thay": "Không tìm thấy",
    "khong du diem": "không đủ điểm",
    "khong co quyen": "không có quyền",
    "Khong co quyen": "Không có quyền",
    "da bi vo hieu hoa": "đã bị vô hiệu hóa",
    "da bi huy": "đã bị hủy",
    "Da bi huy": "Đã bị hủy",
    "da checkout hoac huy": "đã checkout hoặc hủy",
    "Cap nhat hang loat": "Cập nhật hàng loạt",
    "cap nhat hang loat": "cập nhật hàng loạt",
    "Cap nhat thiet bi": "Cập nhật thiết bị",
    "Cap nhat loai thiet bi": "Cập nhật loại thiết bị",
    "Cap nhat preset vi tri thiet bi": "Cập nhật preset vị trí thiết bị",
    "Cap nhat danh muc so quy": "Cập nhật danh mục sổ quỹ",
    "Cap nhat cau hinh hanh vi": "Cập nhật cấu hình hành vi",
    "Cap nhat phuong thuc": "Cập nhật phương thức",
    "Cap nhat tai khoan": "Cập nhật tài khoản",
    "Lich su cap nhat thiet bi": "Lịch sử cập nhật thiết bị",
    "Nhan du hang tu thao tac nhanh": "Nhận đủ hàng từ thao tác nhanh",
    "Ban hang don": "Bán hàng đơn",
    "Xuat kho luc": "Xuất kho lúc",
    "xuat kho luc": "xuất kho lúc",
    "Item kiem kho dang thieu": "Item kiểm kho đang thiếu",
    "SKU kiem kho": "SKU kiểm kho",
    "Phieu tao thu cong chi ho tro": "Phiếu tạo thủ công chỉ hỗ trợ",
    "Phieu nay chi duoc cap nhat ghi chu": "Phiếu này chỉ được cập nhật ghi chú",
    "Phieu nay khong the xoa": "Phiếu này không thể xóa",
    "Chi duoc cap nhat toi da": "Chỉ được cập nhật tối đa",
    "ban ghi moi lan": "bản ghi mỗi lần",
    "Muc ton ket khong hop le": "Mức tồn kết không hợp lệ",
    "Module nay khong con duoc ho tro": "Module này không còn được hỗ trợ",
    "trong app hien tai": "trong app hiện tại",
    "Co the hoan tat ngay": "Có thể hoàn tất ngay",
    "neu toan bo": "nếu toàn bộ",
    "da hoan thanh": "đã hoàn thành",
    "Da doi goi SPA": "Đã đổi gói SPA",
    "da doi dich vu spa trong gio": "đã đổi dịch vụ spa trong giỏ",
    "De trong khi tao moi": "Để trống khi tạo mới",
    "se cap nhat": "sẽ cập nhật",
    "Nhap du hai dot": "Nhập đủ hai đợt",
    "Da cap nhat": "Đã cập nhật",
    "da cap nhat": "đã cập nhật",
    "Tao phieu kiem kho": "Tạo phiếu kiểm kho",
    "phieu kiem kho": "phiếu kiểm kho",
    "Coc tao dich vu": "Cọc tạo dịch vụ",
    "Coc cap nhat don": "Cọc cập nhật đơn",
    "Don doi hang tu": "Đơn đổi hàng từ",
    "Chi cong no": "Chi công nợ",
    "chi cong no": "chi công nợ",
    "Xac nhan tu dong": "Xác nhận tự động",
    "de thanh toan bang diem": "để thanh toán bằng điểm",
    "de dang nhap": "để đăng nhập",
    "de cap nhat": "để cập nhật",
    "de dieu chinh ton": "để điều chỉnh tồn",
    "de quy doi ton kho": "để quy đổi tồn kho",
    "Neu co id trung": "Nếu có id trùng",
    "se cap nhat nhan vien do": "sẽ cập nhật nhân viên đó",
    "Nhan vien khong duoc cap nhat": "Nhân viên không được cập nhật",
    "thong tin duyet so ca": "thông tin duyệt sổ ca",
    "Khong co thong tin so ca de cap nhat": "Không có thông tin sổ ca để cập nhật",
    "tu cap nhat avatar": "tự cập nhật avatar",
    "va tai khoan nhan luong": "và tài khoản nhận lương",
    "Anh link tren dong se cap nhat": "Ảnh link trên dòng sẽ cập nhật",
    "anh cua SKU do": "ảnh của SKU đó",
    "dong trong update se duoc bo qua": "dòng trống update sẽ được bỏ qua",
    "Khong tim thay SKU": "Không tìm thấy SKU",
    "Cap nhat metadata release de API tra ve dung version": "Cập nhật metadata release để API trả về đúng version",
    "va build co the gan voi commit deploy": "và build có thể gắn với commit deploy",
    "Cap nhat tai lieu van hanh": "Cập nhật tài liệu vận hành",
    "va luong deploy VPS": "và luồng deploy VPS",

    # 2-word phrases
    "Khach hang": "Khách hàng",
    "khach hang": "khách hàng",
    "Khach le": "Khách lẻ",
    "Khach doi": "Khách đổi",
    "Thu ngan": "Thu ngân",
    "thu ngan": "thu ngân",
    "Thu tu": "Thu từ",
    "Nhan vien": "Nhân viên",
    "nhan vien": "nhân viên",
    "San pham": "Sản phẩm",
    "san pham": "sản phẩm",
    "Don hang": "Đơn hàng",
    "don hang": "đơn hàng",
    "Thanh toan": "Thanh toán",
    "thanh toan": "thanh toán",
    "Dang nhap": "Đăng nhập",
    "dang nhap": "đăng nhập",
    "Dich vu": "Dịch vụ",
    "dich vu": "dịch vụ",
    "Quan ly": "Quản lý",
    "quan ly": "quản lý",
    "Phieu nhap": "Phiếu nhập",
    "phieu nhap": "phiếu nhập",
    "Nha cung cap": "Nhà cung cấp",
    "nha cung cap": "nhà cung cấp",
    "Ha Noi": "Hà Nội",
    "Viet Nam": "Việt Nam",
    "Huong dan": "Hướng dẫn",
    "huong dan": "hướng dẫn",
    "Lich hen": "Lịch hẹn",
    "Dat lich": "Đặt lịch",
    "So luong": "Số lượng",
    "Don vi": "Đơn vị",
    "Ten san pham": "Tên sản phẩm",
    "Phien ban": "Phiên bản",
    "Ma SP": "Mã SP",
    "Du lieu": "Dữ liệu",
    "du lieu": "dữ liệu",
    "He thong": "Hệ thống",
    "he thong": "hệ thống",
    "Tai khoan": "Tài khoản",
    "tai khoan": "tài khoản",
    "Chuyen khoan": "Chuyển khoản",
    "chuyen khoan": "chuyển khoản",
    "Khong ro": "Không rõ",
    "Dang tai": "Đang tải",
    "Dich vu phu": "Dịch vụ phụ",
    "Cap nhat": "Cập nhật",
    "cap nhat": "cập nhật",
    "Xuat kho": "Xuất kho",
    "xuat kho": "xuất kho",
    "ton kho": "tồn kho",
    "ton tai": "tồn tại",
    "hop le": "hợp lệ",
    "thanh cong": "thành công",
    "mat khau": "mật khẩu",
    "Ban hang": "Bán hàng",
    "ban hang": "bán hàng",
    "Phieu thu": "Phiếu thu",
    "phieu thu": "phiếu thu",
    "ghi chu": "ghi chú",
    "kiem kho": "kiểm kho",
    "luu tru": "lưu trú",
    "Luot luu tru": "Lượt lưu trú",
    "thiet bi": "thiết bị",
    "Thiet bi": "Thiết bị",
    "loai hinh": "loại hình",
    "chi nhanh": "chi nhánh",
    "gio lam": "giờ làm",
    "phai co": "phải có",
    "phai la": "phải là",
    "Phien spa": "Phiên spa",
    "phien spa": "phiên spa",
    "bien the": "biến thể",
    "Bien the": "Biến thể",
    "danh muc": "danh mục",
    "Danh muc": "Danh mục",
    "so ca": "sổ ca",
    "So ca": "Sổ ca",
    "so quy": "sổ quỹ",
    "So quy": "Sổ quỹ",
    "cau hinh": "cấu hình",
    "Cau hinh": "Cấu hình",
    "cong no": "công nợ",
    "Cong no": "Công nợ",
    "Xac nhan": "Xác nhận",
    "xac nhan": "xác nhận",
    "vi tri": "vị trí",
    "Vi tri": "Vị trí",
    "lich su": "lịch sử",
    "Lich su": "Lịch sử",
    "hang loat": "hàng loạt",
    "Hang loat": "Hàng loạt",
    "hanh vi": "hành vi",
    "phuong thuc": "phương thức",
    "Phuong thuc": "Phương thức",
    "dong gia": "dòng giá",
    "Duong dan": "Đường dẫn",
    "duong dan": "đường dẫn",
    "ban ghi": "bản ghi",
    "Ban ghi": "Bản ghi",
    "doi goi": "đổi gói",
    "Da doi": "Đã đổi",
    "da doi": "đã đổi",
    "doi lich": "đổi lịch",
    "doi y": "đổi ý",
    "Da cap": "Đã cập",
    "da cap": "đã cập",
    "Cho an": "Cho ăn",
    "cho an": "cho ăn",
    "hat mem": "hạt mềm",
    "Muc ton": "Mức tồn",
    "muc ton": "mức tồn",
    "ho tro": "hỗ trợ",
    "Ho tro": "Hỗ trợ",
    "hien tai": "hiện tại",
    "dieu chinh": "điều chỉnh",
    "quy doi": "quy đổi",
    "tu dong": "tự động",
    "Tu dong": "Tự động",
    "tao moi": "tạo mới",
    "Tao moi": "Tạo mới",
    "co quyen": "có quyền",
    "thao tac": "thao tác",
    "bo qua": "bỏ qua",
    "thuoc ve": "thuộc về",
    "da bi": "đã bị",
    "Da bi": "Đã bị",
    "da huy": "đã hủy",
    "da tra": "đã trả",
    "da duoc": "đã được",
    "chua duoc": "chưa được",
    "hoan thanh": "hoàn thành",
    "Hoan thanh": "Hoàn thành",
    "hoan tat": "hoàn tất",
    "Hoan tat": "Hoàn tất",
    "van hanh": "vận hành",
    "tai lieu": "tài liệu",

    # Single words (careful - only safe ones)
    "Khong": "Không",
    "khong": "không",
    "Xoa": "Xóa",
    "Nhap": "Nhập",
    "duoc": "được",
    "phai": "phải",
    "Phai": "Phải",
}

# ─── File scanning config ────────────────────────────────────────────
EXTENSIONS = {'.ts', '.tsx', '.js', '.jsx'}
SKIP_DIRS = {'node_modules', '.next', 'dist', '.git', '.turbo', 'coverage', '.gitnexus'}
# Only scan source files, not build output
SOURCE_DIRS = ['apps/web/src', 'apps/api/src', 'packages/ui/src',
               'packages/shared/src', 'packages/database', 'packages/auth/src']

# ─── Core logic ──────────────────────────────────────────────────────

def should_skip(path: Path) -> bool:
    """Skip non-source directories."""
    parts = set(path.parts)
    return bool(parts & SKIP_DIRS)


def find_files(root: Path) -> list[Path]:
    """Find all source files to scan."""
    files = []
    for src_dir in SOURCE_DIRS:
        full = root / src_dir
        if not full.exists():
            continue
        for f in full.rglob('*'):
            if f.suffix in EXTENSIONS and not should_skip(f):
                files.append(f)
    return sorted(files)


def is_in_string_context(line: str, match_start: int) -> bool:
    """Check if position is inside a string literal (rough heuristic)."""
    # Count quotes before match position
    before = line[:match_start]
    # Simple: check if we're inside single or double quotes or backticks
    for q in ["'", '"', '`']:
        count = before.count(q)
        if count % 2 == 1:
            return True
    return False


def build_pattern() -> re.Pattern:
    """Build regex pattern from phrases dict, longest first."""
    # Sort by length descending for greedy matching
    escaped = [re.escape(k) for k in sorted(PHRASES.keys(), key=len, reverse=True)]
    # Word boundary: match whole words/phrases only
    pattern = '|'.join(escaped)
    return re.compile(f'(?<![a-zA-ZÀ-ỹđĐ])({pattern})(?![a-zA-ZÀ-ỹđĐ])')


class Match:
    __slots__ = ('file', 'line_num', 'original', 'fixed', 'line_text')
    def __init__(self, file: Path, line_num: int, original: str, fixed: str, line_text: str):
        self.file = file
        self.line_num = line_num
        self.original = original
        self.fixed = fixed
        self.line_text = line_text


def scan_file(path: Path, pattern: re.Pattern) -> list[Match]:
    """Scan a single file for undiacritized Vietnamese text."""
    matches = []
    try:
        content = path.read_text(encoding='utf-8')
    except (UnicodeDecodeError, PermissionError):
        return matches

    for i, line in enumerate(content.split('\n'), 1):
        for m in pattern.finditer(line):
            phrase = m.group(0)
            replacement = PHRASES.get(phrase)
            if replacement and phrase != replacement:
                matches.append(Match(path, i, phrase, replacement, line.strip()))
    return matches


def fix_file(path: Path, pattern: re.Pattern) -> tuple[int, str]:
    """Fix a single file, returns (count_of_fixes, new_content)."""
    try:
        content = path.read_text(encoding='utf-8')
    except (UnicodeDecodeError, PermissionError):
        return 0, ''

    count = 0
    def replacer(m: re.Match) -> str:
        nonlocal count
        phrase = m.group(0)
        replacement = PHRASES.get(phrase)
        if replacement and phrase != replacement:
            count += 1
            return replacement
        return phrase

    new_content = pattern.sub(replacer, content)
    return count, new_content


# ─── CLI ─────────────────────────────────────────────────────────────

def main():
    # Force UTF-8 output on Windows to avoid cp1252 encoding errors
    if sys.platform == 'win32':
        sys.stdout.reconfigure(encoding='utf-8', errors='replace')
        sys.stderr.reconfigure(encoding='utf-8', errors='replace')

    parser = argparse.ArgumentParser(description='Fix Vietnamese diacritics in Petshop_Management_V2')
    parser.add_argument('--scan', action='store_true', help='Scan and report (default)')
    parser.add_argument('--fix', action='store_true', help='Fix files in-place')
    parser.add_argument('--dry-run', action='store_true', help='Show changes without writing')
    parser.add_argument('--json', action='store_true', help='Output as JSON')
    parser.add_argument('--root', default=None, help='Project root (auto-detected)')
    args = parser.parse_args()

    # Auto-detect project root
    if args.root:
        root = Path(args.root)
    else:
        script_dir = Path(__file__).resolve().parent
        root = script_dir.parent  # tools/ -> project root
    
    if not (root / 'package.json').exists():
        print(f"ERROR: {root} is not a valid project root", file=sys.stderr)
        sys.exit(1)

    pattern = build_pattern()
    files = find_files(root)
    print(f"Scanning {len(files)} files in {root}...\n")

    if args.fix:
        total_fixes = 0
        fixed_files = 0
        for f in files:
            count, new_content = fix_file(f, pattern)
            if count > 0:
                rel = f.relative_to(root)
                if args.dry_run:
                    # Show diff-like output
                    old_content = f.read_text(encoding='utf-8')
                    old_lines = old_content.split('\n')
                    new_lines = new_content.split('\n')
                    print(f"--- {rel}")
                    for j, (old, new) in enumerate(zip(old_lines, new_lines), 1):
                        if old != new:
                            print(f"  L{j}: - {old.strip()}")
                            print(f"  L{j}: + {new.strip()}")
                    print()
                else:
                    f.write_text(new_content, encoding='utf-8')
                    print(f"  [OK] {rel} ({count} fixes)")
                total_fixes += count
                fixed_files += 1

        action = "Would fix" if args.dry_run else "Fixed"
        print(f"\n{'='*50}")
        print(f"{action} {total_fixes} occurrences in {fixed_files} files")
    else:
        # Scan mode
        all_matches: list[Match] = []
        for f in files:
            matches = scan_file(f, pattern)
            all_matches.extend(matches)

        if args.json:
            data = [{"file": str(m.file.relative_to(root)), "line": m.line_num,
                      "original": m.original, "fixed": m.fixed} for m in all_matches]
            print(json.dumps(data, ensure_ascii=False, indent=2))
        else:
            # Group by file
            by_file: dict[Path, list[Match]] = {}
            for m in all_matches:
                by_file.setdefault(m.file, []).append(m)

            for f, matches in sorted(by_file.items()):
                rel = f.relative_to(root)
                print(f"[FILE] {rel} ({len(matches)} matches)")
                for m in matches:
                    print(f"   L{m.line_num}: \"{m.original}\" -> \"{m.fixed}\"")
                    print(f"         {m.line_text[:100]}")
                print()

            print(f"{'='*50}")
            print(f"Total: {len(all_matches)} matches in {len(by_file)} files")
            print(f"\nRun with --fix to apply changes, or --fix --dry-run to preview.")


if __name__ == '__main__':
    main()
