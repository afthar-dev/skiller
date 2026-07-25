import { create } from "zustand";

export const useUIStore = create((set) => ({
  // Modal visibility states
  isCheckoutModalOpen: false,
  checkoutTarget: null, // { type: 'course' | 'plan', item: object }
  
  isWithdrawalModalOpen: false,
  activeModal: null,

  // Actions
  openCheckoutModal: (item, type = "course") =>
    set({ isCheckoutModalOpen: true, checkoutTarget: { item, type } }),
    
  closeCheckoutModal: () =>
    set({ isCheckoutModalOpen: false, checkoutTarget: null }),

  openWithdrawalModal: () => set({ isWithdrawalModalOpen: true }),
  closeWithdrawalModal: () => set({ isWithdrawalModalOpen: false }),

  openModal: (modalName) => set({ activeModal: modalName }),
  closeModal: () => set({ activeModal: null }),
}));
