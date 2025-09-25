const express = require('express');
const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);
const { query, transaction } = require('../config/database');
const { authenticateToken } = require('../middleware/auth');
const { catchAsync, ValidationError, NotFoundError } = require('../middleware/errorHandler');
const { logPayment } = require('../utils/logger');

const router = express.Router();

// Available subscription plans
const SUBSCRIPTION_PLANS = {
  '1_month': {
    name: '1 Month Plan',
    duration: 1,
    price: 39.00,
    features: ['All practice questions', 'Video lessons', 'Progress tracking', 'Mobile access']
  },
  '3_month': {
    name: '3 Month Plan',
    duration: 3,
    price: 79.00,
    features: ['Everything in 1 Month', 'Tutor support', 'Score predictor', 'Priority support']
  },
  '6_month': {
    name: '6 Month Plan',
    duration: 6,
    price: 129.00,
    features: ['Everything in 3 Months', 'Extended practice time', 'Advanced analytics', 'Money-back guarantee']
  }
};

// Get available plans
router.get('/plans', (req, res) => {
  const plans = Object.entries(SUBSCRIPTION_PLANS).map(([key, plan]) => ({
    id: key,
    name: plan.name,
    duration: plan.duration,
    price: plan.price,
    features: plan.features,
    popular: key === '3_month' // Mark 3-month as popular
  }));

  res.json({ plans });
});

// Create payment intent for subscription
router.post('/create-intent', authenticateToken, catchAsync(async (req, res) => {
  const { planId, couponCode } = req.body;

  if (!SUBSCRIPTION_PLANS[planId]) {
    throw new ValidationError('Invalid subscription plan');
  }

  const plan = SUBSCRIPTION_PLANS[planId];
  let amount = plan.price * 100; // Convert to cents
  let discountAmount = 0;
  let couponId = null;

  // Apply coupon if provided
  if (couponCode) {
    const coupons = await query(
      `SELECT * FROM coupons 
       WHERE code = ? AND is_active = 1 
         AND (valid_from IS NULL OR valid_from <= CURDATE())
         AND (valid_until IS NULL OR valid_until >= CURDATE())
         AND used_count < max_uses`,
      [couponCode]
    );

    if (coupons.length > 0) {
      const coupon = coupons[0];
      couponId = coupon.id;

      if (plan.price >= coupon.minimum_amount) {
        if (coupon.discount_type === 'percent') {
          discountAmount = (amount * coupon.discount_value) / 100;
        } else {
          discountAmount = coupon.discount_value * 100; // Convert to cents
        }
        amount = Math.max(amount - discountAmount, 0);
      }
    } else {
      throw new ValidationError('Invalid or expired coupon code');
    }
  }

  // Create Stripe payment intent
  const paymentIntent = await stripe.paymentIntents.create({
    amount: Math.round(amount),
    currency: 'usd',
    metadata: {
      userId: req.user.id.toString(),
      planId: planId,
      couponId: couponId ? couponId.toString() : null
    }
  });

  logPayment(req.user.id, amount / 100, 'intent_created', paymentIntent.id, {
    planId,
    couponCode,
    discountAmount: discountAmount / 100
  });

  res.json({
    clientSecret: paymentIntent.client_secret,
    amount: amount / 100,
    originalAmount: plan.price,
    discount: discountAmount / 100,
    plan: {
      id: planId,
      name: plan.name,
      duration: plan.duration
    }
  });
}));

// Confirm payment and activate subscription
router.post('/confirm', authenticateToken, catchAsync(async (req, res) => {
  const { paymentIntentId } = req.body;

  if (!paymentIntentId) {
    throw new ValidationError('Payment intent ID required');
  }

  // Retrieve payment intent from Stripe
  const paymentIntent = await stripe.paymentIntents.retrieve(paymentIntentId);

  if (paymentIntent.status !== 'succeeded') {
    throw new ValidationError('Payment not completed');
  }

  const { userId, planId, couponId } = paymentIntent.metadata;

  if (parseInt(userId) !== req.user.id) {
    throw new ValidationError('Payment intent does not belong to current user');
  }

  if (!SUBSCRIPTION_PLANS[planId]) {
    throw new ValidationError('Invalid subscription plan');
  }

  const plan = SUBSCRIPTION_PLANS[planId];

  // Process subscription in transaction
  const result = await transaction(async (connection) => {
    // Create subscription record
    const startDate = new Date();
    const endDate = new Date();
    endDate.setMonth(endDate.getMonth() + plan.duration);

    const subscriptionResult = await connection.execute(
      `INSERT INTO subscriptions (user_id, plan_name, amount, status, start_date, end_date, stripe_subscription_id)
       VALUES (?, ?, ?, 'active', ?, ?, ?)`,
      [req.user.id, plan.name, paymentIntent.amount / 100, startDate, endDate, paymentIntent.id]
    );

    // Update user subscription status
    await connection.execute(
      `UPDATE users 
       SET subscription_status = 'active', subscription_end = ?
       WHERE id = ?`,
      [endDate, req.user.id]
    );

    // Update coupon usage if used
    if (couponId) {
      await connection.execute(
        'UPDATE coupons SET used_count = used_count + 1 WHERE id = ?',
        [couponId]
      );
    }

    return {
      subscriptionId: subscriptionResult[0].insertId,
      startDate,
      endDate
    };
  });

  logPayment(req.user.id, paymentIntent.amount / 100, 'completed', paymentIntent.id, {
    planId,
    subscriptionId: result.subscriptionId
  });

  res.json({
    message: 'Subscription activated successfully',
    subscription: {
      id: result.subscriptionId,
      plan: plan.name,
      status: 'active',
      startDate: result.startDate,
      endDate: result.endDate
    }
  });
}));

// Get user's payment history
router.get('/history', authenticateToken, catchAsync(async (req, res) => {
  const { page = 1, limit = 10 } = req.query;
  const offset = (page - 1) * limit;

  const payments = await query(
    `SELECT s.*, 
            CASE 
                WHEN s.status = 'active' AND s.end_date > NOW() THEN 'active'
                WHEN s.status = 'active' AND s.end_date <= NOW() THEN 'expired'
                ELSE s.status
            END as current_status
     FROM subscriptions s
     WHERE s.user_id = ?
     ORDER BY s.created_at DESC
     LIMIT ? OFFSET ?`,
    [req.user.id, parseInt(limit), parseInt(offset)]
  );

  const total = await query(
    'SELECT COUNT(*) as count FROM subscriptions WHERE user_id = ?',
    [req.user.id]
  );

  res.json({
    payments: payments.map(payment => ({
      id: payment.id,
      planName: payment.plan_name,
      amount: parseFloat(payment.amount),
      currency: payment.currency,
      status: payment.current_status,
      startDate: payment.start_date,
      endDate: payment.end_date,
      createdAt: payment.created_at
    })),
    pagination: {
      page: parseInt(page),
      limit: parseInt(limit),
      total: parseInt(total[0].count),
      pages: Math.ceil(total[0].count / limit)
    }
  });
}));

// Get current subscription status
router.get('/subscription/status', authenticateToken, catchAsync(async (req, res) => {
  const subscriptions = await query(
    `SELECT * FROM subscriptions 
     WHERE user_id = ? AND status = 'active'
     ORDER BY created_at DESC
     LIMIT 1`,
    [req.user.id]
  );

  if (subscriptions.length === 0) {
    return res.json({
      hasActiveSubscription: false,
      subscription: null
    });
  }

  const subscription = subscriptions[0];
  const now = new Date();
  const endDate = new Date(subscription.end_date);
  const isActive = endDate > now;

  res.json({
    hasActiveSubscription: isActive,
    subscription: {
      id: subscription.id,
      planName: subscription.plan_name,
      status: isActive ? 'active' : 'expired',
      startDate: subscription.start_date,
      endDate: subscription.end_date,
      daysRemaining: isActive ? Math.ceil((endDate - now) / (1000 * 60 * 60 * 24)) : 0
    }
  });
}));

// Cancel subscription
router.post('/subscription/cancel', authenticateToken, catchAsync(async (req, res) => {
  const subscriptions = await query(
    `SELECT * FROM subscriptions 
     WHERE user_id = ? AND status = 'active'
     ORDER BY created_at DESC
     LIMIT 1`,
    [req.user.id]
  );

  if (subscriptions.length === 0) {
    throw new NotFoundError('No active subscription found');
  }

  const subscription = subscriptions[0];

  // Update subscription status
  await query(
    `UPDATE subscriptions 
     SET status = 'cancelled' 
     WHERE id = ?`,
    [subscription.id]
  );

  // Update user subscription status
  await query(
    `UPDATE users 
     SET subscription_status = 'expired'
     WHERE id = ?`,
    [req.user.id]
  );

  logPayment(req.user.id, 0, 'cancelled', subscription.stripe_subscription_id, {
    subscriptionId: subscription.id
  });

  res.json({
    message: 'Subscription cancelled successfully',
    subscription: {
      id: subscription.id,
      status: 'cancelled',
      endDate: subscription.end_date
    }
  });
}));

// Webhook for Stripe events
router.post('/webhook', express.raw({ type: 'application/json' }), (req, res) => {
  const sig = req.headers['stripe-signature'];
  let event;

  try {
    event = stripe.webhooks.constructEvent(req.body, sig, process.env.STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    console.error('Webhook signature verification failed:', err.message);
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }

  // Handle the event
  switch (event.type) {
    case 'payment_intent.succeeded':
      console.log('Payment succeeded:', event.data.object.id);
      break;
    case 'payment_intent.payment_failed':
      console.log('Payment failed:', event.data.object.id);
      break;
    default:
      console.log(`Unhandled event type ${event.type}`);
  }

  res.json({ received: true });
});

// Apply coupon (validate only)
router.post('/validate-coupon', authenticateToken, catchAsync(async (req, res) => {
  const { couponCode, planId } = req.body;

  if (!couponCode || !planId) {
    throw new ValidationError('Coupon code and plan ID required');
  }

  if (!SUBSCRIPTION_PLANS[planId]) {
    throw new ValidationError('Invalid subscription plan');
  }

  const coupons = await query(
    `SELECT * FROM coupons 
     WHERE code = ? AND is_active = 1 
       AND (valid_from IS NULL OR valid_from <= CURDATE())
       AND (valid_until IS NULL OR valid_until >= CURDATE())
       AND used_count < max_uses`,
    [couponCode]
  );

  if (coupons.length === 0) {
    throw new ValidationError('Invalid or expired coupon code');
  }

  const coupon = coupons[0];
  const plan = SUBSCRIPTION_PLANS[planId];

  if (plan.price < coupon.minimum_amount) {
    throw new ValidationError(`This coupon requires a minimum purchase of $${coupon.minimum_amount}`);
  }

  let discountAmount;
  if (coupon.discount_type === 'percent') {
    discountAmount = (plan.price * coupon.discount_value) / 100;
  } else {
    discountAmount = coupon.discount_value;
  }

  const finalAmount = Math.max(plan.price - discountAmount, 0);

  res.json({
    valid: true,
    coupon: {
      id: coupon.id,
      code: coupon.code,
      discountType: coupon.discount_type,
      discountValue: coupon.discount_value,
      discountAmount: Math.round(discountAmount * 100) / 100
    },
    pricing: {
      originalAmount: plan.price,
      discountAmount: Math.round(discountAmount * 100) / 100,
      finalAmount: Math.round(finalAmount * 100) / 100
    }
  });
}));

module.exports = router;