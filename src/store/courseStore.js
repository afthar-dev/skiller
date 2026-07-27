import { create } from "zustand";
import { api, formatApiError } from "../lib/api";
import {
  coursePayload,
  normalizeStudioData,
  lessonPayload,
} from "../lib/courseStudio";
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
  studioLoading: false,
  studioSaving: false,
  studioError: null,

  setCategory: (category) => set({ selectedCategory: category }),
  clearError: () => set({ error: null }),
  clearStudioError: () => set({ studioError: null }),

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

  fetchCourseStudio: async (courseId) => {
    set({ studioLoading: true, studioError: null });
    try {
      const { data } = await api.get(`/courses/${courseId}`);
      return normalizeStudioData(data);
    } catch (err) {
      const message =
        formatApiError(err.response?.data?.detail) ||
        "Could not load this course.";
      set({ studioError: message });
      throw err;
    } finally {
      set({ studioLoading: false });
    }
  },

  createCourse: async ({ course, lessons = [] }) => {
    set({ studioSaving: true, studioError: null });
    try {
      const prepared = lessons.map((lesson, index) => ({
        ...lesson,
        order_index: index + 1,
      }));
      const { data } = await api.post("/courses", {
        ...coursePayload(course),
        lesson_items: prepared.map(lessonPayload),
      });
      await get().fetchCourses();
      return data;
    } catch (err) {
      const message =
        formatApiError(err.response?.data?.detail) || "Could not create course.";
      set({ studioError: message });
      throw err;
    } finally {
      set({ studioSaving: false });
    }
  },

  saveCourseStudio: async ({ courseId, course, lessons, originalLessonIds }) => {
    set({ studioSaving: true, studioError: null });
    try {
      const prepared = lessons.map((lesson, index) => ({
        ...lesson,
        order_index: index + 1,
      }));

      if (!courseId) {
        await get().createCourse({ course, lessons: prepared });
        return true;
      }

      const oldIds = Array.isArray(originalLessonIds) ? originalLessonIds : [];
      const nextIds = new Set(prepared.map((lesson) => lesson.id).filter(Boolean));

      await Promise.all(
        oldIds
          .filter((id) => !nextIds.has(id))
          .map((id) => api.delete(`/lessons/${id}`)),
      );
      await Promise.all(
        prepared.map((lesson) =>
          lesson.id
            ? api.patch(`/lessons/${lesson.id}`, lessonPayload(lesson))
            : api.post(`/courses/${courseId}/lessons`, lessonPayload(lesson)),
        ),
      );

      return true;
    } catch (err) {
      const message =
        formatApiError(err.response?.data?.detail) ||
        "Could not save course changes.";
      set({ studioError: message });
      throw err;
    } finally {
      set({ studioSaving: false });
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
