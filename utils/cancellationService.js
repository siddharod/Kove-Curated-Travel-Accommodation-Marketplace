const { CANCELLATION_POLICIES } = require('./constants');

const MS_PER_HOUR = 60 * 60 * 1000;

function getCancellationDeadline(checkInDate, policyKey = 'moderate') {
  const checkInMs = new Date(checkInDate).getTime();
  if (policyKey === 'flexible') {
    return new Date(checkInMs - 24 * MS_PER_HOUR);
  }
  if (policyKey === 'strict') {
    return new Date(checkInMs - 14 * 24 * MS_PER_HOUR);
  }
  return new Date(checkInMs - 5 * 24 * MS_PER_HOUR);
}

/**
 * Calculates refund eligibility strictly as an accounting calculation.
 * Never falsely claims a payment gateway refund has been executed when none is configured.
 */
function calculateRefundEligibility({ booking, cancelledBy = 'guest', now = new Date() }) {
  const policyKey = booking.cancellationPolicySnapshot || 'moderate';
  const totalPaidBase = Number(booking.totalAmount || 0);
  const hoursUntilCheckIn = (new Date(booking.checkIn).getTime() - now.getTime()) / MS_PER_HOUR;

  let refundPercent = 0;
  let policyApplied = CANCELLATION_POLICIES[policyKey]?.summary || 'Moderate policy';

  if (cancelledBy === 'host' || cancelledBy === 'admin') {
    refundPercent = 100;
    policyApplied = `Cancelled by ${cancelledBy} — 100% guest refund eligibility`;
  } else if (policyKey === 'flexible') {
    refundPercent = hoursUntilCheckIn >= 24 ? 100 : 0;
  } else if (policyKey === 'moderate') {
    if (hoursUntilCheckIn >= 5 * 24) refundPercent = 100;
    else if (hoursUntilCheckIn >= 24) refundPercent = 50;
    else refundPercent = 0;
  } else if (policyKey === 'strict') {
    if (hoursUntilCheckIn >= 14 * 24) refundPercent = 100;
    else if (hoursUntilCheckIn >= 7 * 24) refundPercent = 50;
    else refundPercent = 0;
  }

  const eligibleAmount = Math.round((totalPaidBase * refundPercent) / 100);

  return {
    eligibleAmount,
    refundPercent,
    policyApplied,
    calculatedAt: now,
    executionStatus: eligibleAmount > 0 ? 'calculated_pending_gateway' : 'no_refund_eligible',
  };
}

module.exports = {
  getCancellationDeadline,
  calculateRefundEligibility,
};

