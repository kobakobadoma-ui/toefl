const nodemailer = require('nodemailer');
const { logger } = require('./logger');
require('dotenv').config();

// Create transporter
const createTransporter = () => {
  return nodemailer.createTransporter({
    host: process.env.EMAIL_HOST || 'smtp.gmail.com',
    port: process.env.EMAIL_PORT || 587,
    secure: false, // true for 465, false for other ports
    auth: {
      user: process.env.EMAIL_USER,
      pass: process.env.EMAIL_PASSWORD
    }
  });
};

// Send email function
const sendEmail = async (options) => {
  try {
    const transporter = createTransporter();
    
    const mailOptions = {
      from: process.env.EMAIL_FROM || 'BestMyTest <noreply@bestmytest.com>',
      to: options.to,
      subject: options.subject,
      text: options.text,
      html: options.html || generateEmailTemplate(options.template, options.data)
    };

    const result = await transporter.sendMail(mailOptions);
    logger.info('Email sent successfully', { to: options.to, subject: options.subject });
    return result;
  } catch (error) {
    logger.error('Email sending failed', { error: error.message, to: options.to });
    throw error;
  }
};

// Generate email template
const generateEmailTemplate = (template, data = {}) => {
  const templates = {
    'welcome': welcomeTemplate(data),
    'password-reset': passwordResetTemplate(data),
    'subscription-activated': subscriptionTemplate(data),
    'test-completed': testCompletedTemplate(data)
  };

  return templates[template] || defaultTemplate(data);
};

// Email templates
const welcomeTemplate = (data) => `
<!DOCTYPE html>
<html>
<head>
    <meta charset="utf-8">
    <title>Welcome to BestMyTest</title>
</head>
<body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
    <div style="max-width: 600px; margin: 0 auto; padding: 20px;">
        <h1 style="color: #667eea; text-align: center;">Welcome to BestMyTest!</h1>
        
        <p>Hello ${data.firstName || 'Student'},</p>
        
        <p>Welcome to BestMyTest - your complete TOEFL preparation platform! We're excited to help you achieve your target score.</p>
        
        <div style="background: #f8f9fa; padding: 20px; border-radius: 8px; margin: 20px 0;">
            <h3>Your free trial includes:</h3>
            <ul>
                <li>Access to 1,000+ practice questions</li>
                <li>Expert video lessons</li>
                <li>Progress tracking</li>
                <li>Full practice tests</li>
            </ul>
        </div>
        
        <p>Ready to start your TOEFL preparation?</p>
        
        <div style="text-align: center; margin: 30px 0;">
            <a href="${data.dashboardUrl || '#'}" style="background: #667eea; color: white; padding: 12px 30px; text-decoration: none; border-radius: 5px; display: inline-block;">Start Practicing</a>
        </div>
        
        <p>If you have any questions, don't hesitate to contact our support team.</p>
        
        <p>Best of luck with your TOEFL preparation!<br>
        The BestMyTest Team</p>
        
        <hr style="margin: 30px 0; border: 1px solid #eee;">
        <p style="font-size: 12px; color: #666; text-align: center;">
            BestMyTest - Complete TOEFL Preparation Platform
        </p>
    </div>
</body>
</html>
`;

const passwordResetTemplate = (data) => `
<!DOCTYPE html>
<html>
<head>
    <meta charset="utf-8">
    <title>Reset Your Password</title>
</head>
<body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
    <div style="max-width: 600px; margin: 0 auto; padding: 20px;">
        <h1 style="color: #667eea; text-align: center;">Password Reset Request</h1>
        
        <p>Hello,</p>
        
        <p>You requested to reset your password for your BestMyTest account.</p>
        
        <div style="text-align: center; margin: 30px 0;">
            <a href="${data.resetUrl}" style="background: #ff6b6b; color: white; padding: 12px 30px; text-decoration: none; border-radius: 5px; display: inline-block;">Reset Password</a>
        </div>
        
        <p>This link will expire in 1 hour for security reasons.</p>
        
        <p>If you didn't request this password reset, please ignore this email.</p>
        
        <p>Best regards,<br>
        The BestMyTest Team</p>
    </div>
</body>
</html>
`;

const subscriptionTemplate = (data) => `
<!DOCTYPE html>
<html>
<head>
    <meta charset="utf-8">
    <title>Subscription Activated</title>
</head>
<body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
    <div style="max-width: 600px; margin: 0 auto; padding: 20px;">
        <h1 style="color: #4ecdc4; text-align: center;">Subscription Activated!</h1>
        
        <p>Hello ${data.firstName || 'Student'},</p>
        
        <p>Your ${data.planName} subscription has been successfully activated!</p>
        
        <div style="background: #f8f9fa; padding: 20px; border-radius: 8px; margin: 20px 0;">
            <h3>Your subscription details:</h3>
            <p><strong>Plan:</strong> ${data.planName}</p>
            <p><strong>Start Date:</strong> ${data.startDate}</p>
            <p><strong>End Date:</strong> ${data.endDate}</p>
            <p><strong>Amount:</strong> $${data.amount}</p>
        </div>
        
        <p>You now have access to all premium features including tutor support, advanced analytics, and unlimited practice tests.</p>
        
        <div style="text-align: center; margin: 30px 0;">
            <a href="${data.dashboardUrl || '#'}" style="background: #4ecdc4; color: white; padding: 12px 30px; text-decoration: none; border-radius: 5px; display: inline-block;">Access Dashboard</a>
        </div>
        
        <p>Thank you for choosing BestMyTest!</p>
        
        <p>Best regards,<br>
        The BestMyTest Team</p>
    </div>
</body>
</html>
`;

const testCompletedTemplate = (data) => `
<!DOCTYPE html>
<html>
<head>
    <meta charset="utf-8">
    <title>Test Results</title>
</head>
<body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
    <div style="max-width: 600px; margin: 0 auto; padding: 20px;">
        <h1 style="color: #667eea; text-align: center;">Test Completed!</h1>
        
        <p>Hello ${data.firstName || 'Student'},</p>
        
        <p>You've completed the ${data.testName}. Here are your results:</p>
        
        <div style="background: #f8f9fa; padding: 20px; border-radius: 8px; margin: 20px 0; text-align: center;">
            <h2 style="color: #4ecdc4; margin: 0;">Your Score: ${data.score}%</h2>
            <p>Correct Answers: ${data.correctAnswers}/${data.totalQuestions}</p>
        </div>
        
        <p>Keep practicing to improve your score! Check your detailed progress in your dashboard.</p>
        
        <div style="text-align: center; margin: 30px 0;">
            <a href="${data.resultsUrl || '#'}" style="background: #667eea; color: white; padding: 12px 30px; text-decoration: none; border-radius: 5px; display: inline-block;">View Detailed Results</a>
        </div>
        
        <p>Keep up the great work!</p>
        
        <p>Best regards,<br>
        The BestMyTest Team</p>
    </div>
</body>
</html>
`;

const defaultTemplate = (data) => `
<!DOCTYPE html>
<html>
<head>
    <meta charset="utf-8">
    <title>BestMyTest</title>
</head>
<body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
    <div style="max-width: 600px; margin: 0 auto; padding: 20px;">
        <h1 style="color: #667eea; text-align: center;">BestMyTest</h1>
        <p>${data.message || 'Thank you for using BestMyTest!'}</p>
        <p>Best regards,<br>The BestMyTest Team</p>
    </div>
</body>
</html>
`;

// Send welcome email
const sendWelcomeEmail = async (userEmail, firstName, dashboardUrl) => {
  return await sendEmail({
    to: userEmail,
    subject: 'Welcome to BestMyTest - Start Your TOEFL Preparation!',
    template: 'welcome',
    data: { firstName, dashboardUrl }
  });
};

// Send password reset email
const sendPasswordResetEmail = async (userEmail, resetUrl) => {
  return await sendEmail({
    to: userEmail,
    subject: 'Reset Your BestMyTest Password',
    template: 'password-reset',
    data: { resetUrl }
  });
};

// Send subscription confirmation
const sendSubscriptionEmail = async (userEmail, firstName, subscriptionData) => {
  return await sendEmail({
    to: userEmail,
    subject: 'Subscription Activated - BestMyTest',
    template: 'subscription-activated',
    data: { firstName, ...subscriptionData }
  });
};

// Send test completion email
const sendTestCompletionEmail = async (userEmail, firstName, testData) => {
  return await sendEmail({
    to: userEmail,
    subject: `Test Results: ${testData.testName} - BestMyTest`,
    template: 'test-completed',
    data: { firstName, ...testData }
  });
};

module.exports = {
  sendEmail,
  sendWelcomeEmail,
  sendPasswordResetEmail,
  sendSubscriptionEmail,
  sendTestCompletionEmail
};