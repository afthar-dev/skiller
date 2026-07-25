import { create } from "zustand";
import { api, formatApiError } from "../lib/api";
import { loadRazorpay } from "../lib/razorpay";

export const useCourseStore = create((set, get) => ({
  courses: [],
  activeCourse: null,
  categories: ["All"],
  selectedCategory: "All",
  loading: false,
  enrolling: false,
  purchasing: false,
  error: null,

  setCategory: (category) => set({ selectedCategory: category }),
  clearError: () => set({ error: null }),

  fetchCourses: async () => {
    set({ loading: true, error: null });
    try {
      const { data } = await api.get("/courses");
      const categoryList = ["All", ...new Set(data.map((c) => c.category).filter(Boolean))];
      set({ courses: data, categories: categoryList });
      return data;
    } catch (err) {
      const message = formatApiError(err.response?.data?.detail) || "Failed to load courses";
      set({ error: message });
      throw err;
    } finally {
      set({ loading: false });
    }
  },

  fetchCourseById: async (id) => {
    set({ loading: true, error: null });
    try {
      const { data } = await api.get(`/courses/${id}`);
      set({ activeCourse: data });
      return data;
    } catch (err) {
      const message = formatApiError(err.response?.data?.detail) || "Failed to load course details";
      set({ error: message });
      throw err;
    } finally {
      set({ loading: false });
    }
  },

  enrollInFreeCourse: async (courseId) => {
    set({ enrolling: true, error: null });
    try {
      const { data } = await api.post(`/courses/${courseId}/enroll`);
      // Refresh course list or update course enrollment state
      await get().fetchCourses();
      return data;
    } catch (err) {
      const message = formatApiError(err.response?.data?.detail) || "Enrollment failed";
      set({ error: message });
      throw err;
    } finally {
      set({ enrolling: false });
    }
  },

  purchasePaidCourse: async (courseId, userDetails = {}) => {
    set({ purchasing: true, error: null });
    try {
      const { data } = await api.post(`/courses/${courseId}/purchase`);
      
      // If purchase response requires Razorpay payment gateway order
      if (data.status === "order_created" || data.order_id) {
        const Razorpay = await loadRazorpay();
        if (!Razorpay) throw new Error("Razorpay SDK could not be initialized");

        return new Promise((resolve, reject) => {
          const rzp = new Razorpay({
            key: data.key_id,
            amount: data.amount,
            currency: data.currency || "INR",
            name: "Skiller Course",
            description: data.course_title || "Course Purchase",
            order_id: data.order_id,
            prefill: {
              name: userDetails.name || "",
              email: userDetails.email || "",
            },
            handler: async (response) => {
              try {
                const verifyRes = await api.post("/billing/verify-payment", {
                  razorpay_order_id: response.razorpay_order_id,
                  razorpay_payment_id: response.razorpay_payment_id,
                  razorpay_signature: response.razorpay_signature,
                });
                await get().fetchCourses();
                resolve(verifyRes.data);
              } catch (verifyErr) {
                const msg = formatApiError(verifyErr.response?.data?.detail) || "Payment verification failed";
                set({ error: msg });
                reject(verifyErr);
              }
            },
            modal: {
              ondismiss: () => reject(new Error("Checkout cancelled by user")),
            },
          });
          rzp.open();
        });
      }

      // Direct success response (e.g. 100% token discount or free)
      await get().fetchCourses();
      return data;
    } catch (err) {
      const message = formatApiError(err.response?.data?.detail) || err.message || "Purchase failed";
      set({ error: message });
      throw err;
    } finally {
      set({ purchasing: false });
    }
  },
}));
