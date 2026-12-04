-- After successful SMTP authentication, enable one shared mail dispatch schedule.
select cron.schedule('cedar-unified-membership-mail','2-59/10 * * * *',$job$select public.cedar_dispatch_mail();$job$);
