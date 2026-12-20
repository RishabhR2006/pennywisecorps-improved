/*
 * PennyWise: the one place that says which Supabase project the site talks to.
 * Every page loads this file right after supabase-js, so switching projects means editing only these two lines.
 *
 * The anon key is the project's public key: Supabase designs it to be shipped to browsers. What keeps each user's
 * data private is Row Level Security in the database (see supabase/schema.sql), not this key.
 * Never put the service_role / secret key here.
 */
window.PW_CONFIG = Object.freeze({
  SUPABASE_URL: 'https://xgznsqrywhpslkxumdxe.supabase.co',
  SUPABASE_ANON_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inhnem5zcXJ5d2hwc2xreHVtZHhlIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTcwNjMzODIsImV4cCI6MjExMjYzOTM4Mn0.WdGSBl-BrekEafe1bVVlxrUs2mo5BuBtC02eBPj1VYw',
  // The website's address. Links in emails (confirm your email, reset your password) point here, also when they
  // are asked for from inside the phone app, whose pages are not on the web.
  SITE_URL: 'https://pennywisecorps.pages.dev/'
});
