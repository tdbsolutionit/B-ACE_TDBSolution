import { toast } from '@/components/ui/toast';
import { ApiError } from './auth';

export function handleApiError(error: any) {
  console.error("Chi tiết lỗi:", error);

  if (error.message === 'Failed to fetch' || error.name === 'TypeError') {
    return toast.error('Mất kết nối đến máy chủ. Vui lòng kiểm tra mạng!');
  }

  if (error instanceof ApiError) {
    const status = error.status;
    const data: any = error.data;
    let serverMessage = error.message;
    
    if (Array.isArray(data?.message)) {
      serverMessage = data.message[0];
    }

    if (status === 400) return toast.error(`Dữ liệu không hợp lệ: ${serverMessage}`);
    if (status === 401) return toast.error('Phiên đăng nhập hết hạn.');
    if (status === 403) return toast.error('Bạn không có quyền thực hiện thao tác này!');
    if (status === 404) return toast.error('Dữ liệu không tồn tại hoặc đã bị xóa!');
    if (status === 409) return toast.error(serverMessage || 'Dữ liệu đã tồn tại!');
    if (status >= 500) return toast.error('Hệ thống đang bảo trì. Vui lòng thử lại sau!');
    
    return toast.error(serverMessage || 'Đã có lỗi xảy ra.');
  }

  return toast.error(error?.message || 'Đã có lỗi xảy ra. Vui lòng thử lại.');
}