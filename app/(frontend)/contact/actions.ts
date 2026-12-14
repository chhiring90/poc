"use server";

import {
  createBooking,
  getAvailableSlots,
  type BookingInput,
  type CreateBookingResult,
  type SlotsResult,
} from "@/lib/booking/service";
import {
  createEnquiry,
  type EnquiryInput,
  type EnquiryResult,
} from "@/lib/contact/service";

// All public on purpose: anyone can send a brief or book a call. Validation,
// the honeypot, per-email limits and double-booking checks live in
// lib/contact and lib/booking.

export async function submitEnquiry(input: EnquiryInput): Promise<EnquiryResult> {
  return createEnquiry(input);
}

export async function fetchBookingSlots(): Promise<SlotsResult> {
  return getAvailableSlots();
}

export async function submitBooking(input: BookingInput): Promise<CreateBookingResult> {
  return createBooking(input);
}
