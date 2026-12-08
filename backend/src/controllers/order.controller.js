const Order = require('../models/Order');
const Product = require('../models/Product');
const transporter = require('../config/mailer');
const crypto = require('crypto');
const mongoose = require('mongoose');

const generateOrderNumber = () => {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const randomChars = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `SS-${year}${month}${day}-${randomChars}`;
};

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const INDIAN_PHONE_REGEX = /^[6789]\d{9}$/;
const PINCODE_REGEX = /^\d{6}$/;

/**
 * Create a new order
 * @route POST /api/orders
 * @desc Create order for a single product
 * @access Public (rate limited)
 */
exports.createOrder = async (req, res) => {
  try {
    const { productId, quantity, customer, shippingAddress, notes } = req.body;

    // Validate productId: must be a string and a valid 24-char hex ObjectId
    if (typeof productId !== 'string' || !mongoose.Types.ObjectId.isValid(productId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid product.'
      });
    }

    // Validate quantity: must be an integer from 1 to 20 (reject strings, floats, objects)
    if (typeof quantity !== 'number' || !Number.isInteger(quantity) || quantity < 1 || quantity > 20) {
      return res.status(400).json({
        success: false,
        message: 'Quantity must be an integer between 1 and 20.'
      });
    }

    const parsedQuantity = quantity;

    // Validate customer: must be a plain object (not null, not array)
    if (typeof customer !== 'object' || customer === null || Array.isArray(customer)) {
      return res.status(400).json({
        success: false,
        message: 'Customer information is required.'
      });
    }

    const { name, email, phone } = customer;

    // Validate customer name: must be a string, reject objects/arrays, trim before validating
    if (typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Customer name is required.'
      });
    }

    const trimmedName = name.trim();
    if (trimmedName.length > 100) {
      return res.status(400).json({
        success: false,
        message: 'Customer name cannot exceed 100 characters.'
      });
    }

    // Validate customer email: must be a string, reject objects/arrays, trim and validate format
    if (typeof email !== 'string' || !email.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Customer email is required.'
      });
    }

    const trimmedEmail = email.trim();
    if (!EMAIL_REGEX.test(trimmedEmail)) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid email address.'
      });
    }

    // Validate customer phone: must be a string, reject objects/arrays, trim and validate
    if (typeof phone !== 'string' || !phone.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Customer phone number is required.'
      });
    }

    const trimmedPhone = phone.trim().replace(/[^0-9+]/g, '');
    // Remove +91 prefix if present, then validate 10 digits
    const phoneDigits = trimmedPhone.replace(/^\+91/, '');
    if (!INDIAN_PHONE_REGEX.test(phoneDigits)) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid 10-digit Indian phone number.'
      });
    }

    // Validate shipping address: must be a plain object (not null, not array)
    if (typeof shippingAddress !== 'object' || shippingAddress === null || Array.isArray(shippingAddress)) {
      return res.status(400).json({
        success: false,
        message: 'Shipping address is required.'
      });
    }

    const { line1, line2, city, state, pincode, country } = shippingAddress;

    // Validate address line 1: must be a string, reject objects/arrays, trim before validating
    if (typeof line1 !== 'string' || !line1.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Address line 1 is required.'
      });
    }

    const trimmedLine1 = line1.trim();
    if (trimmedLine1.length > 200) {
      return res.status(400).json({
        success: false,
        message: 'Address line 1 cannot exceed 200 characters.'
      });
    }

    // Validate address line 2: optional, but if provided must be string, trim before validating
    const trimmedLine2 = line2 && typeof line2 === 'string' ? line2.trim() : '';
    if (trimmedLine2.length > 200) {
      return res.status(400).json({
        success: false,
        message: 'Address line 2 cannot exceed 200 characters.'
      });
    }

    // Validate city: must be a string, reject objects/arrays, trim before validating
    if (typeof city !== 'string' || !city.trim()) {
      return res.status(400).json({
        success: false,
        message: 'City is required.'
      });
    }

    const trimmedCity = city.trim();
    if (trimmedCity.length > 100) {
      return res.status(400).json({
        success: false,
        message: 'City cannot exceed 100 characters.'
      });
    }

    // Validate state: must be a string, reject objects/arrays, trim before validating
    if (typeof state !== 'string' || !state.trim()) {
      return res.status(400).json({
        success: false,
        message: 'State is required.'
      });
    }

    const trimmedState = state.trim();
    if (trimmedState.length > 100) {
      return res.status(400).json({
        success: false,
        message: 'State cannot exceed 100 characters.'
      });
    }

    // Validate pincode: must be a string matching 6-digit pattern
    if (typeof pincode !== 'string' || !PINCODE_REGEX.test(pincode.trim())) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid 6-digit pincode.'
      });
    }

    const trimmedPincode = pincode.trim();

    // Validate country: optional string
    const trimmedCountry = country && typeof country === 'string' ? country.trim() : 'India';

    // Validate notes if provided: optional string, trim before validating length
    if (notes && typeof notes === 'string') {
      const trimmedNotes = notes.trim();
      if (trimmedNotes.length > 500) {
        return res.status(400).json({
          success: false,
          message: 'Notes cannot exceed 500 characters.'
        });
      }
    }

    // Fetch product from database
    const product = await Product.findById(productId);

    if (!product) {
      return res.status(400).json({
        success: false,
        message: 'Product not found.'
      });
    }

    if (!product.isActive) {
      return res.status(400).json({
        success: false,
        message: 'This product is currently inactive.'
      });
    }

    if (product.price === null || product.price === undefined) {
      return res.status(400).json({
        success: false,
        message: 'This product does not have a valid price.'
      });
    }

    // Compute unitPrice and totalAmount from server side (never trust client)
    const unitPrice = product.price;
    const totalAmount = unitPrice * parsedQuantity;

    // Create order
    const orderNumber = generateOrderNumber();
    const order = await Order.create({
      orderNumber,
      product: product._id,
      productTitle: product.title,
      unitPrice,
      quantity: parsedQuantity,
      totalAmount,
      customer: {
        name: trimmedName,
        email: trimmedEmail,
        phone: trimmedPhone
      },
      shippingAddress: {
        line1: trimmedLine1,
        line2: trimmedLine2,
        city: trimmedCity,
        state: trimmedState,
        pincode: trimmedPincode,
        country: trimmedCountry
      },
      notes: notes ? notes.trim() : ''
    });

    // Send emails (don't fail order if email fails)
    const contactEmails = process.env.CONTACT_EMAILS?.split(',') || [];

    // Email to contact recipients (admin notification)
    const adminMailOptions = {
      from: `"STEMSAGE Store" <${process.env.EMAIL_USER}>`,
      to: contactEmails.join(','),
      subject: `New Order: ${order.orderNumber}`,
      text: `
New Order Details:

Order Number: ${order.orderNumber}
Product: ${order.productTitle}
Quantity: ${order.quantity}
Unit Price: ₹${order.unitPrice}
Total Amount: ₹${order.totalAmount}

Customer:
${order.customer.name}
Email: ${order.customer.email}
Phone: ${order.customer.phone}

Shipping Address:
${order.shippingAddress.line1}
${order.shippingAddress.line2 || ''}
${order.shippingAddress.city}, ${order.shippingAddress.state} - ${order.shippingAddress.pincode}
${order.shippingAddress.country}

${order.notes ? `Notes: ${order.notes}` : ''}
      `.trim()
    };

    try {
      await transporter.sendMail(adminMailOptions);
    } catch (emailError) {
      console.error('Error sending admin order email:', emailError.message);
      // Don't fail the order - just log the error
    }

    // Confirmation email to customer
    const customerMailOptions = {
      from: `"STEMSAGE Store" <${process.env.EMAIL_USER}>`,
      to: trimmedEmail,
      subject: `Order Confirmation: ${order.orderNumber}`,
      text: `
Dear ${order.customer.name},

Thank you for your order! Here are the details:

Order Number: ${order.orderNumber}
Product: ${order.productTitle}
Quantity: ${order.quantity}
Total Amount: ₹${order.totalAmount}

We'll process your order soon and notify you of updates.

If you have any questions, please contact us.

Best regards,
STEMSAGE Team
      `.trim()
    };

    try {
      await transporter.sendMail(customerMailOptions);
    } catch (emailError) {
      console.error('Error sending customer confirmation email:', emailError.message);
      // Don't fail the order - just log the error
    }

    return res.status(201).json({
      success: true,
      message: 'Order created successfully.',
      data: {
        orderNumber: order.orderNumber
      }
    });
  } catch (error) {
    console.error('Error creating order:', error);
    const response = {
      success: false,
      message: 'Server error creating order.'
    };
    if (process.env.NODE_ENV !== 'production') {
      response.error = error.message;
    }
    return res.status(500).json(response);
  }
};

/**
 * Get all orders (admin only)
 * @route GET /api/admin/orders
 * @desc Get all orders (newest first)
 * @access Admin
 */
exports.getOrders = async (req, res) => {
  try {
    const orders = await Order.find()
      .sort({ createdAt: -1 })
      .populate('product', 'title price isActive');

    return res.status(200).json({
      success: true,
      count: orders.length,
      data: orders
    });
  } catch (error) {
    console.error('Error fetching orders:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Server error fetching orders.'
    });
  }
};

/**
 * Get single order by ID (admin only)
 * @route GET /api/admin/orders/:id
 * @desc Get order by ID
 * @access Admin
 */
exports.getOrderById = async (req, res) => {
  try {
    const order = await Order.findById(req.params.id)
      .populate('product', 'title price isActive');

    if (!order) {
      return res.status(404).json({
        success: false,
        message: 'Order not found.'
      });
    }

    return res.status(200).json({
      success: true,
      data: order
    });
  } catch (error) {
    if (error.name === 'CastError') {
      return res.status(400).json({
        success: false,
        message: 'Invalid order ID format.'
      });
    }
    console.error('Error fetching order:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Server error fetching order.'
    });
  }
};

/**
 * Update order status and/or payment status (admin only)
 * @route PUT /api/admin/orders/:id
 * @desc Update order status and payment status
 * @access Admin
 */
exports.updateOrder = async (req, res) => {
  try {
    const { status, paymentStatus } = req.body;

    const validStatuses = ['new', 'confirmed', 'paid', 'shipped', 'delivered', 'cancelled'];
    const validPaymentStatuses = ['pending', 'paid', 'failed'];

    if (status !== undefined && !validStatuses.includes(status)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid status value.'
      });
    }

    if (paymentStatus !== undefined && !validPaymentStatuses.includes(paymentStatus)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid payment status value.'
      });
    }

    const updateFields = {};
    if (status !== undefined) updateFields.status = status;
    if (paymentStatus !== undefined) updateFields.paymentStatus = paymentStatus;

    const order = await Order.findByIdAndUpdate(
      req.params.id,
      updateFields,
      { new: true, runValidators: true }
    ).populate('product', 'title price');

    if (!order) {
      return res.status(404).json({
        success: false,
        message: 'Order not found.'
      });
    }

    return res.status(200).json({
      success: true,
      message: 'Order updated successfully.',
      data: order
    });
  } catch (error) {
    if (error.name === 'CastError') {
      return res.status(400).json({
        success: false,
        message: 'Invalid order ID format.'
      });
    }
    console.error('Error updating order:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Server error updating order.'
    });
  }
};

/**
 * Delete order (admin only)
 * @route DELETE /api/admin/orders/:id
 * @desc Delete order
 * @access Admin
 */
exports.deleteOrder = async (req, res) => {
  try {
    const order = await Order.findByIdAndDelete(req.params.id);

    if (!order) {
      return res.status(404).json({
        success: false,
        message: 'Order not found.'
      });
    }

    return res.status(200).json({
      success: true,
      message: 'Order deleted successfully.'
    });
  } catch (error) {
    if (error.name === 'CastError') {
      return res.status(400).json({
        success: false,
        message: 'Invalid order ID format.'
      });
    }
    console.error('Error deleting order:', error.message);
    return res.status(500).json({
      success: false,
      message: 'Server error deleting order.'
    });
  }
};