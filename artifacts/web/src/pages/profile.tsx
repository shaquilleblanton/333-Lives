import { useRef, useState } from "react";
import { useGetMe, useUpdateMe, getGetMeQueryKey } from "@workspace/api-client-react";
import { useUpload } from "@workspace/object-storage-web";
import { User as UserIcon, Shield, Activity, Award, Target, Save, Camera, Loader2, LogOut, Sparkles } from "lucide-react";
import { useClerk } from "@clerk/react";
import { basePath } from "@/lib/clerk";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { ErrorRetryView } from "@/components/ui/error-retry-view";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { useLocation } from "wouter";
import { SignedImg } from "@/components/signed-media";
import { AiSettingsCard } from "@/components/ai-consent";
import { BlockedPeopleCard } from "@/components/moderation";
import { APP_VERSION } from "@/app-version";
import { DeleteAccountCard } from "@/components/delete-account";


export default function Profile() {
  const { data: user, isLoading, isError, refetch } = useGetMe();
  const { signOut } = useClerk();
  const [, setLocation] = useLocation();
  const updateMe = useUpdateMe();
  const { uploadFile } = useUpload({ feature: "avatar" });
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [isEditing, setIsEditing] = useState(false);
  const [name, setName] = useState("");
  const [bio, setBio] = useState("");
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);

  const handleEdit = () => {
    if (user) {
      setName(user.name);
      setBio(user.bio || "");
      setIsEditing(true);
    }
  };

  const handleSave = () => {
    updateMe.mutate({ data: { name, bio } }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getGetMeQueryKey() });
        setIsEditing(false);
        toast({ title: "Identity updated", description: "Your changes have been saved to your profile." });
      },
      onError: () => toast({ variant: "destructive", title: "Couldn't save", description: "Please try again." }),
    });
  };

  const handleAvatarSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast({ variant: "destructive", title: "Unsupported file", description: "Please choose an image." });
      return;
    }
    setIsUploadingAvatar(true);
    try {
      const res = await uploadFile(file);
      if (!res?.objectPath) throw new Error("no path");
      await new Promise<void>((resolve, reject) => {
        updateMe.mutate({ data: { avatarUrl: res.objectPath } }, {
          onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: getGetMeQueryKey() });
            toast({ title: "Photo updated", description: "Your new profile photo is live." });
            resolve();
          },
          onError: () => reject(new Error("save failed")),
        });
      });
    } catch {
      toast({ variant: "destructive", title: "Upload failed", description: "We couldn't update your photo. Please try again." });
    } finally {
      setIsUploadingAvatar(false);
    }
  };

  if (isError) {
    return (
      <div className="p-6 md:p-12 max-w-4xl mx-auto w-full pt-20">
        <ErrorRetryView
          title="Couldn't load your profile"
          description="We had trouble loading your account details. Check your connection and try again."
          onRetry={() => refetch()}
        />
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="p-6 md:p-12 max-w-4xl mx-auto w-full space-y-10">
        <Skeleton className="h-48 w-full rounded-2xl bg-muted/30" />
        <Skeleton className="h-64 w-full rounded-2xl bg-muted/30" />
      </div>
    );
  }

  if (!user) return null;

  return (
    <div className="p-6 md:p-12 max-w-4xl mx-auto w-full space-y-12 animate-in fade-in duration-700 slide-in-from-bottom-4">
      <header className="space-y-2 border-b border-border/50 pb-8 flex justify-between items-end">
        <div>
          <h1 className="text-3xl md:text-4xl font-serif text-foreground">Identity & Settings</h1>
          <p className="text-muted-foreground font-subheading text-base">
            Manage your presence and platform preferences.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => signOut({ redirectUrl: basePath || "/" })}
          className="text-muted-foreground hover:text-foreground"
        >
          <LogOut className="w-4 h-4 mr-2" />
          Sign out
        </Button>
      </header>

      <AiSettingsCard />

      <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleAvatarSelected} />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
        <div className="md:col-span-1 space-y-6">
          <div className="bg-card/40 border border-border/50 p-6 rounded-2xl text-center backdrop-blur-sm relative">
            <div className="relative w-24 h-24 mx-auto mb-4">
              <div className="w-24 h-24 bg-primary/10 border border-primary/30 rounded-full flex items-center justify-center text-primary overflow-hidden">
                {user.avatarUrl || user.avatarAccessUrl ? (
                  <SignedImg accessUrl={user.avatarAccessUrl} legacyPath={user.avatarUrl} mediaRef={{ resource: "avatar", id: user.id }} alt={user.name} className="w-full h-full object-cover" fallback={<UserIcon className="w-10 h-10" />} />
                ) : (
                  <UserIcon className="w-10 h-10" />
                )}
              </div>
              <button
                onClick={() => !isUploadingAvatar && fileInputRef.current?.click()}
                disabled={isUploadingAvatar}
                className="absolute bottom-0 right-0 w-8 h-8 rounded-full bg-primary text-primary-foreground flex items-center justify-center border-2 border-card hover:bg-primary/90 transition-colors disabled:opacity-70"
                aria-label="Change profile photo"
              >
                {isUploadingAvatar ? <Loader2 className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4" />}
              </button>
            </div>
            {isEditing ? (
              <div className="space-y-4 text-left">
                <div className="space-y-2">
                  <label className="text-xs font-subheading uppercase tracking-wider text-muted-foreground">Full Name</label>
                  <Input value={name} onChange={(e) => setName(e.target.value)} className="bg-background border-border/50" />
                </div>
                <div className="space-y-2">
                  <label className="text-xs font-subheading uppercase tracking-wider text-muted-foreground">Biography</label>
                  <Textarea value={bio} onChange={(e) => setBio(e.target.value)} className="bg-background border-border/50 resize-none h-24" />
                </div>
                <div className="flex gap-2 pt-2">
                  <Button onClick={() => setIsEditing(false)} variant="outline" className="flex-1">Cancel</Button>
                  <Button onClick={handleSave} disabled={updateMe.isPending} className="flex-1 bg-primary text-primary-foreground hover:bg-primary/90">
                    <Save className="w-4 h-4 mr-2" />
                    Save
                  </Button>
                </div>
              </div>
            ) : (
              <>
                <h2 className="text-2xl font-serif text-foreground">{user.name}</h2>
                <p className="text-sm text-muted-foreground mb-4">{user.email}</p>
                <p className="text-sm text-foreground/80 italic font-serif">
                  "{user.bio || "Building a legacy, day by day."}"
                </p>
                <Button onClick={handleEdit} variant="outline" size="sm" className="w-full mt-4">
                  Edit Profile
                </Button>
              </>
            )}
          </div>

          <div className="bg-primary/5 border border-primary/20 p-6 rounded-2xl">
            <h3 className="text-sm font-subheading uppercase tracking-wider text-primary mb-4 flex items-center gap-2">
              <Shield className="w-4 h-4" />
              The 333 Method
            </h3>
            <div className="space-y-4 text-sm text-foreground/80">
              <p>A daily practice for intentional living:</p>
              <ul className="space-y-2">
                <li><strong className="text-foreground">3 Intentions</strong> set each morning.</li>
                <li><strong className="text-foreground">3 Habits</strong> maintained daily.</li>
                <li><strong className="text-foreground">3 Minutes</strong> of reflection nightly.</li>
              </ul>
            </div>
          </div>
        </div>

        <div className="md:col-span-2 space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-card/30 border border-border/50 p-6 rounded-2xl">
              <Activity className="w-6 h-6 text-secondary mb-3" />
              <p className="text-3xl font-serif text-foreground">{user.streakDays}</p>
              <p className="text-sm text-muted-foreground font-subheading uppercase tracking-wider mt-1">Day Streak</p>
            </div>
            <div className="bg-card/30 border border-border/50 p-6 rounded-2xl">
              <Award className="w-6 h-6 text-accent mb-3" />
              <p className="text-3xl font-serif text-foreground">{user.messagesSent}</p>
              <p className="text-sm text-muted-foreground font-subheading uppercase tracking-wider mt-1">Messages Secured</p>
            </div>
            <div className="bg-card/30 border border-border/50 p-6 rounded-2xl">
              <Target className="w-6 h-6 text-primary mb-3" />
              <p className="text-3xl font-serif text-foreground">{user.goalsActive}</p>
              <p className="text-sm text-muted-foreground font-subheading uppercase tracking-wider mt-1">Active Goals</p>
            </div>
          </div>

          <button
            onClick={() => setLocation("/review")}
            className="w-full group bg-gradient-to-r from-primary/10 to-secondary/5 border border-primary/25 hover:border-primary/50 rounded-2xl p-6 text-left transition-all duration-200 hover:from-primary/15 hover:to-secondary/10"
          >
            <div className="flex items-center justify-between">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-primary" />
                  <p className="text-xs font-subheading uppercase tracking-widest text-primary">Year in Review</p>
                </div>
                <p className="text-xl font-serif text-foreground">Your {new Date().getFullYear()}, wrapped.</p>
                <p className="text-sm text-muted-foreground">Days active, streaks, growth, your people — all in one place.</p>
              </div>
              <div className="w-10 h-10 rounded-full bg-primary/10 border border-primary/25 flex items-center justify-center group-hover:bg-primary/20 transition-colors ml-4 shrink-0">
                <Sparkles className="w-5 h-5 text-primary" />
              </div>
            </div>
          </button>
          <BlockedPeopleCard />
          <DeleteAccountCard />
          <p className="text-xs text-muted-foreground font-subheading text-center" data-testid="text-app-version">333 Lives web · version {APP_VERSION}</p>
        </div>
      </div>
    </div>
  );
}
