const { createClient } = require("@supabase/supabase-js");

const supabaseUrl = "https://yqgjtsfzezjhjjrermrn.supabase.co";
const supabaseAnonKey = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InlxZ2p0c2Z6ZXpqaGpqcmVybXJuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODIyOTI4ODUsImV4cCI6MjA5Nzg2ODg4NX0.Cy7X3yqzLSqmQpzfR_4JVRx81N5259WEL5GsZRKjevk";

const supabase = createClient(supabaseUrl, supabaseAnonKey);

async function run() {
  const { data, error } = await supabase
    .from("businesses")
    .select("id,name")
    .limit(10);

  console.log("DATA:", data);
  console.log("ERROR:", error);
}

run();